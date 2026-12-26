import assert from "node:assert/strict";
import {
  ALL_PROVIDER_SCHEMAS,
  CONNECTION_GROUPS,
  CONNECTION_META,
  LEGACY_PROVIDER_SCHEMAS,
  findProviderSchema,
} from "@/lib/provider-schemas";

const UNREGISTERED_OR_STUB_KEYS = [
  "market_data/tushare_cn",
  "market_data/polygon_us",
  "market_data/hkex_feed",
  "dex/gmx",
  "dex/dydx",
];

export const tests: Array<[string, () => void]> = [
  [
    "curated catalog keeps only essential authoritative providers without stubs or unregistered adapters",
    () => {
      assert.equal(ALL_PROVIDER_SCHEMAS.length, 25);
      const keys = ALL_PROVIDER_SCHEMAS.map((s) => `${s.category}/${s.name}`);
      assert.equal(new Set(keys).size, keys.length, "duplicate curated provider key");
      for (const bad of UNREGISTERED_OR_STUB_KEYS) {
        assert.ok(!keys.includes(bad), `curated catalog must not expose ${bad}`);
      }
    },
  ],
  [
    "every curated provider has metadata description and belongs to a visible connection group",
    () => {
      const groupCategories = new Set(CONNECTION_GROUPS.flatMap((g) => g.categories));
      for (const schema of ALL_PROVIDER_SCHEMAS) {
        const key = `${schema.category}/${schema.name}`;
        assert.ok(groupCategories.has(schema.category), `${key} missing from CONNECTION_GROUPS`);
        assert.ok(
          CONNECTION_META[key]?.purpose && CONNECTION_META[key].purpose.trim().length > 0,
          `${key} missing CONNECTION_META.purpose`,
        );
      }
    },
  ],
  [
    "legacy schemas stay disjoint from curated catalog and remain resolvable via findProviderSchema",
    () => {
      const curatedKeys = new Set(ALL_PROVIDER_SCHEMAS.map((s) => `${s.category}/${s.name}`));
      for (const legacy of LEGACY_PROVIDER_SCHEMAS) {
        const key = `${legacy.category}/${legacy.name}`;
        assert.ok(!curatedKeys.has(key), `legacy schema ${key} overlaps curated catalog`);
        assert.equal(legacy.legacy, true);
        assert.equal(findProviderSchema(legacy.category, legacy.name)?.name, legacy.name);
      }
      assert.equal(findProviderSchema("llm", "openrouter")?.name, "openrouter");
      assert.equal(findProviderSchema("llm", "ollama")?.legacy, true);
    },
  ],
  [
    "telegram notification defaults to real delivery (dry_run=false) so order tickets are not silently dropped",
    () => {
      const tg = findProviderSchema("notification", "telegram");
      assert.ok(tg, "telegram schema missing");
      const dryRunField = tg.configFields.find((f) => f.key === "dry_run");
      assert.equal(dryRunField?.defaultValue, "false");
    },
  ],
];
