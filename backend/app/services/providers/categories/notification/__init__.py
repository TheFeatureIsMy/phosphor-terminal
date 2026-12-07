"""Notification provider registrations."""
from app.services.providers.registry import registry

from app.services.providers.categories.notification.telegram import TelegramProvider
from app.services.providers.categories.notification.discord import DiscordProvider
from app.services.providers.categories.notification.email import EmailProvider
from app.services.providers.categories.notification.webhook import WebhookProvider
from app.services.providers.categories.notification.dingtalk import DingTalkProvider
from app.services.providers.categories.notification.wecom import WeComProvider
from app.services.providers.categories.notification.wxpusher import WxPusherProvider


for _cls in (
    TelegramProvider,
    DiscordProvider,
    EmailProvider,
    WebhookProvider,
    DingTalkProvider,
    WeComProvider,
    WxPusherProvider,
):
    registry.register(_cls)
