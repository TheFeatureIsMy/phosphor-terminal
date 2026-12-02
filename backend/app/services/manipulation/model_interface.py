"""Model interface for manipulation detection — swappable between rules and ML."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field


@dataclass
class ModelPrediction:
    manipulation_type: str        # M1-M8 or "none"
    confidence: float             # 0-1
    type_probabilities: dict[str, float] = field(default_factory=dict)
    stage_prediction: str = ""    # lifecycle stage
    stage_confidence: float = 0.0
    feature_importance: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "manipulation_type": self.manipulation_type,
            "confidence": self.confidence,
            "type_probabilities": self.type_probabilities,
            "stage_prediction": self.stage_prediction,
            "stage_confidence": self.stage_confidence,
            "feature_importance": self.feature_importance,
        }


class ManipulationModel(ABC):
    """Abstract model interface. Swap implementations without changing callers."""

    @property
    @abstractmethod
    def model_version(self) -> str: ...

    @property
    @abstractmethod
    def model_type(self) -> str: ...

    @abstractmethod
    def predict(self, features: dict[str, float]) -> ModelPrediction: ...

    @abstractmethod
    def predict_batch(self, feature_list: list[dict[str, float]]) -> list[ModelPrediction]: ...


class RulesBasedModel(ManipulationModel):
    """v1: Wraps the existing ManipulationPatternClassifier as a model."""

    @property
    def model_version(self) -> str:
        return "rules-v1"

    @property
    def model_type(self) -> str:
        return "rules"

    def predict(self, features: dict[str, float]) -> ModelPrediction:
        from app.services.manipulation.classifier import ManipulationPatternClassifier
        clf = ManipulationPatternClassifier()
        matches = clf.classify(features)

        if not matches:
            return ModelPrediction(manipulation_type="none", confidence=0.0)

        primary = matches[0]
        type_probs = {m.manipulation_type: m.confidence for m in matches}

        # Feature importance: which features contributed most
        importance = {}
        for key, val in primary.evidence.items():
            if isinstance(val, (int, float)):
                importance[key] = val / 100.0

        return ModelPrediction(
            manipulation_type=primary.manipulation_type,
            confidence=primary.confidence,
            type_probabilities=type_probs,
            feature_importance=importance,
        )

    def predict_batch(self, feature_list: list[dict[str, float]]) -> list[ModelPrediction]:
        return [self.predict(f) for f in feature_list]


class MLStagePredictor(ManipulationModel):
    """v2: LightGBM predictor for manipulation type and next lifecycle stage.

    Trains lazily from persisted/collected ``TrainingSample`` vectors once at
    least ``MIN_SAMPLES`` samples exist; falls back to ``RulesBasedModel``
    for predictions prior to fitting.
    """

    MIN_SAMPLES = 20

    def __init__(self) -> None:
        self._fallback = RulesBasedModel()
        self._feature_names: list[str] = []
        self._type_classes: list[str] = []
        self._stage_classes: list[str] = []
        self._type_clf = None
        self._stage_clf = None
        self._trained = False

    @property
    def model_version(self) -> str:
        return "lgbm-v2" if self._trained else "rules-v1-fallback"

    @property
    def model_type(self) -> str:
        return "lightgbm" if self._trained else "rules_fallback"

    @property
    def is_trained(self) -> bool:
        return self._trained

    def fit(self, feature_dicts: list[dict[str, float]], types: list[str], stages: list[str]) -> bool:
        """Fit manipulation-type and lifecycle-stage classifiers (LightGBM with sklearn GBDT fallback)."""
        if len(feature_dicts) < self.MIN_SAMPLES or len(set(types)) < 2:
            return False
        import numpy as np

        def _make_clf():
            try:
                import lightgbm as lgb
                return lgb.LGBMClassifier(n_estimators=40, num_leaves=15, verbosity=-1, random_state=42)
            except (ImportError, OSError):
                from sklearn.ensemble import GradientBoostingClassifier
                return GradientBoostingClassifier(n_estimators=40, max_depth=3, random_state=42)

        keys = sorted({k for d in feature_dicts for k, v in d.items() if isinstance(v, (int, float))})
        if not keys:
            return False
        X = np.array([[float(d.get(k, 0.0)) for k in keys] for d in feature_dicts], dtype=float)

        try:
            type_classes = sorted(set(types))
            y_type = np.array([type_classes.index(t) for t in types], dtype=int)
            type_clf = _make_clf()
            type_clf.fit(X, y_type)

            stage_clf = None
            stage_classes = sorted(set(stages))
            if len(stage_classes) >= 2:
                y_stage = np.array([stage_classes.index(s) for s in stages], dtype=int)
                stage_clf = _make_clf()
                stage_clf.fit(X, y_stage)
        except Exception:
            return False

        self._feature_names = keys
        self._type_classes = type_classes
        self._stage_classes = stage_classes
        self._type_clf = type_clf
        self._stage_clf = stage_clf
        self._trained = True
        return True

    def predict(self, features: dict[str, float]) -> ModelPrediction:
        if not self._trained or self._type_clf is None:
            return self._fallback.predict(features)

        import numpy as np
        row = np.array([[float(features.get(k, 0.0)) for k in self._feature_names]], dtype=float)
        probs = self._type_clf.predict_proba(row)[0]
        best_idx = int(np.argmax(probs))
        type_probs = {cls_name: round(float(p), 4) for cls_name, p in zip(self._type_classes, probs)}

        stage_pred = ""
        stage_conf = 0.0
        if self._stage_clf is not None:
            s_probs = self._stage_clf.predict_proba(row)[0]
            s_idx = int(np.argmax(s_probs))
            stage_pred = self._stage_classes[s_idx]
            stage_conf = round(float(s_probs[s_idx]), 4)

        importances = getattr(self._type_clf, "feature_importances_", None)
        feat_imp: dict[str, float] = {}
        if importances is not None:
            total = float(sum(importances)) or 1.0
            feat_imp = {
                k: round(float(val) / total, 4)
                for k, val in zip(self._feature_names, importances)
                if val > 0
            }

        return ModelPrediction(
            manipulation_type=self._type_classes[best_idx],
            confidence=round(float(probs[best_idx]), 4),
            type_probabilities=type_probs,
            stage_prediction=stage_pred,
            stage_confidence=stage_conf,
            feature_importance=feat_imp,
        )

    def predict_batch(self, feature_list: list[dict[str, float]]) -> list[ModelPrediction]:
        return [self.predict(f) for f in feature_list]

    def status_dict(self) -> dict:
        return {
            "is_trained": self._trained,
            "model_version": self.model_version,
            "model_type": self.model_type,
            "feature_count": len(self._feature_names),
            "type_classes": list(self._type_classes),
            "stage_classes": list(self._stage_classes),
            "min_samples": self.MIN_SAMPLES,
        }


_ACTIVE_ML_PREDICTOR = MLStagePredictor()


def get_active_ml_predictor() -> MLStagePredictor:
    """Return the shared process-wide MLStagePredictor instance."""
    return _ACTIVE_ML_PREDICTOR
