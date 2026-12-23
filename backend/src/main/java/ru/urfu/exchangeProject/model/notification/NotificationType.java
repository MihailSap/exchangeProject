package ru.urfu.exchangeProject.model.notification;

public enum NotificationType {
    // Критические уведомления
    ACCOUNT_FREEZE,
    MODERATOR_ALARM,
    MODERATOR_WARNING,
    REJECT_LOT_MODERATOR,

    // Важные уведомления
    NEW_OFFER,
    OFFER_ACCEPTED,
    OFFER_REJECTED,
    NEW_MESSAGE,
    NEW_REVIEW,
    ACCOUNT_UNFREEZE,

    // Информационные уведомления
    LOT_ARCHIVED,
    APPROVE_LOT_MODERATOR,
    LOT_REPUBLICATED,
    OFFER_COMPLETED,
    LOT_UPDATED, OFFER_CANCELLED
}
