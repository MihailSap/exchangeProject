package ru.urfu.exchangeProject.mapper;

import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.dto.notifications.NotificationResponse;
import ru.urfu.exchangeProject.dto.notifications.NotificationsSettingsResponse;
import ru.urfu.exchangeProject.model.notification.Notification;
import ru.urfu.exchangeProject.model.notification.NotificationsSettings;

import java.util.Locale;

@Component
public class NotificationMapper {

    public NotificationsSettingsResponse mapToNotificationsSettingsResponse(
            NotificationsSettings notificationsSettings){
        return new NotificationsSettingsResponse(
                notificationsSettings.isNewOffers(),
                notificationsSettings.isChatMessages(),
                notificationsSettings.isReviews(),
                notificationsSettings.isInfo()
        );
    }

    public NotificationResponse mapToNotificationResponse(Notification notification) {
        return new NotificationResponse(
                notification.getId(),
                notification.getType() != null
                        ? (notification.getType() == ru.urfu.exchangeProject.model.notification.NotificationType.MODERATOR_ALARM
                                ? "moderator_warning" : notification.getType().name().toLowerCase(Locale.ROOT))
                        : "unknown",
                notification.getPriority() != null
                        ? notification.getPriority().name().toLowerCase(Locale.ROOT)
                        : "info",
                notification.getTitle(),
                notification.getText(),
                notification.getLink(),
                notification.isRead(),
                notification.getCreatedAt(),
                notification.getAcknowledgedAt() != null,
                notification.getAcknowledgedAt(),
                notification.getGroupCount()
        );
    }
}
