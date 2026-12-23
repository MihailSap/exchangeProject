package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.notification.Notification;
import ru.urfu.exchangeProject.model.user.User;

import java.time.Instant;
import java.util.List;

@Repository
public interface NotificationRepository extends
        JpaRepository<Notification, Long>,
        JpaSpecificationExecutor<Notification> {
    java.util.Optional<Notification> findFirstByUserAndGroupKeyAndIsReadFalseAndExpiresAtAfterOrderByIdDesc(User user, String groupKey, Instant now);

    @org.springframework.data.jpa.repository.Modifying
    @Query("delete from Notification n where n.expiresAt <= :now")
    void deleteExpired(@Param("now") Instant now);

    List<Notification> findByUserAndTypeInAndAcknowledgedAtIsNullOrderByCreatedAtAscIdAsc(User user, List<ru.urfu.exchangeProject.model.notification.NotificationType> types);

    @org.springframework.data.jpa.repository.Modifying
    @Query("delete from Notification n where n.user = :user and (n.type is null or n.type not in :types or n.acknowledgedAt is not null)")
    void clear(@Param("user") User user, @Param("types") List<ru.urfu.exchangeProject.model.notification.NotificationType> types);

    @Query("""
            SELECT n FROM Notification n
            WHERE n.user = :user
            AND n.isRead = false
            AND (n.expiresAt IS NULL OR n.expiresAt > :now)
            """)
    List<Notification> findActualUnreadByUser(
            @Param("user") User user,
            @Param("now") Instant now
    );

    @Query("""
            SELECT COUNT(n) FROM Notification n
            WHERE n.user = :user
            AND n.isRead = false
            AND (n.expiresAt IS NULL OR n.expiresAt > :now)
            """)
    long countActualUnreadByUser(
            @Param("user") User user,
            @Param("now") Instant now
    );
}