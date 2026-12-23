
package ru.urfu.exchangeProject.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.lot.DeliveryMethod;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.lot.LotType;
import ru.urfu.exchangeProject.model.user.UserStatus;

import java.math.BigDecimal;
import java.util.List;

@Repository
public interface LotRepository extends JpaRepository<Lot, Long> {

    @Query(
            value = """
                SELECT l
                FROM Lot l
                JOIN l.user u
                WHERE (
                    u.status <> :frozenStatus
                    OR (
                        :allowFrozenCurrentUser = true
                        AND u.id = :currentUserId
                    )
                )

                      AND (
                          :q = ''
                          OR LOWER(COALESCE(l.title, ''))
                             LIKE CONCAT('%', LOWER(:q), '%')
                          OR LOWER(COALESCE(l.description, ''))
                             LIKE CONCAT('%', LOWER(:q), '%')
                      )

                      AND (
                          :categoryId IS NULL
                          OR l.category.id IN :categoryIds
                      )

                      AND (
                          :region = ''
                          OR LOWER(l.region) = LOWER(:region)
                      )

                      AND (
                          :type IS NULL
                          OR l.type = :type
                      )

                      AND (
                          :filterByDeliveryMethod = false
                          OR l.deliveryMethod IN :deliveryMethods
                      )

                  AND (
                       :byUser IS NULL
                       OR u.id = :byUser
                  )

                AND (
                    :filterByCurrentUser = false
                    OR (
                        :excludeCurrentUser = false
                        AND u.id = :currentUserId
                    )
                    OR (
                        :excludeCurrentUser = true
                        AND u.id <> :currentUserId
                    )
                )
                  AND (
                       :filterByStatus = false
                       OR l.status IN :statuses
                  )

                      AND (
                          :minCost IS NULL
                          OR l.estimatedCost >= :minCost
                      )

                  AND (
                       :maxCost IS NULL
                       OR l.estimatedCost <= :maxCost
                  )
                """,
            countQuery = """
                SELECT COUNT(l)
                FROM Lot l
                JOIN l.user u
                WHERE (
                    u.status <> :frozenStatus
                    OR (
                        :allowFrozenCurrentUser = true
                        AND u.id = :currentUserId
                    )
                )

                      AND (
                          :q = ''
                          OR LOWER(COALESCE(l.title, ''))
                             LIKE CONCAT('%', LOWER(:q), '%')
                          OR LOWER(COALESCE(l.description, ''))
                             LIKE CONCAT('%', LOWER(:q), '%')
                      )

                      AND (
                          :categoryId IS NULL
                          OR l.category.id IN :categoryIds
                      )

                      AND (
                          :region = ''
                          OR LOWER(l.region) = LOWER(:region)
                      )

                      AND (
                          :type IS NULL
                          OR l.type = :type
                      )

                      AND (
                          :filterByDeliveryMethod = false
                          OR l.deliveryMethod IN :deliveryMethods
                      )

                  AND (
                       :byUser IS NULL
                       OR u.id = :byUser
                  )

                AND (
                    :filterByCurrentUser = false
                    OR (
                        :excludeCurrentUser = false
                        AND u.id = :currentUserId
                    )
                    OR (
                        :excludeCurrentUser = true
                        AND u.id <> :currentUserId
                    )
                )
                  AND (
                       :filterByStatus = false
                       OR l.status IN :statuses
                  )

                      AND (
                          :minCost IS NULL
                          OR l.estimatedCost >= :minCost
                      )

                      AND (
                          :maxCost IS NULL
                          OR l.estimatedCost <= :maxCost
                      )
                    """
    )
    Page<Lot> searchLots(
            @Param("frozenStatus") UserStatus frozenStatus,
            @Param("q") String q,
            @Param("categoryId") Long categoryId,
            @Param("categoryIds") List<Long> categoryIds,
            @Param("region") String region,
            @Param("type") LotType type,
            @Param("filterByDeliveryMethod") boolean filterByDeliveryMethod,
            @Param("deliveryMethods") List<DeliveryMethod> deliveryMethods,
            @Param("byUser") Long byUser,
            @Param("filterByCurrentUser") boolean filterByCurrentUser,
            @Param("excludeCurrentUser") boolean excludeCurrentUser,
            @Param("currentUserId") Long currentUserId,
            @Param("allowFrozenCurrentUser") boolean allowFrozenCurrentUser,
            @Param("filterByStatus") boolean filterByStatus,
            @Param("statuses") List<LotStatus> statuses,
            @Param("minCost") BigDecimal minCost,
            @Param("maxCost") BigDecimal maxCost,
            Pageable pageable
    );

    @Query("""
        SELECT l
        FROM Lot l
        JOIN l.user u
        WHERE l.id <> :lotId
          AND l.category.id = :categoryId
          AND l.type = :type
          AND l.status = :activeStatus
          AND u.status <> :frozenStatus
        ORDER BY l.createdAt DESC, l.id DESC
        """)
    List<Lot> findSimilarByCategoryAndType(
            @Param("lotId") Long lotId,
            @Param("categoryId") Long categoryId,
            @Param("type") LotType type,
            @Param("activeStatus") LotStatus activeStatus,
            @Param("frozenStatus") UserStatus frozenStatus,
            Pageable pageable
    );

    @Query("""
        SELECT l
        FROM Lot l
        JOIN l.user u
        WHERE l.id <> :lotId
          AND l.category.id = :categoryId
          AND l.type <> :type
          AND l.status = :activeStatus
          AND u.status <> :frozenStatus
        ORDER BY l.createdAt DESC, l.id DESC
        """)
    List<Lot> findSimilarByCategory(
            @Param("lotId") Long lotId,
            @Param("categoryId") Long categoryId,
            @Param("type") LotType type,
            @Param("activeStatus") LotStatus activeStatus,
            @Param("frozenStatus") UserStatus frozenStatus,
            Pageable pageable
    );

    @Query("""
        SELECT l
        FROM Lot l
        JOIN l.user u
        WHERE l.id <> :lotId
          AND l.category.id <> :categoryId
          AND l.type = :type
          AND l.status = :activeStatus
          AND u.status <> :frozenStatus
        ORDER BY l.createdAt DESC, l.id DESC
        """)
    List<Lot> findSimilarByType(
            @Param("lotId") Long lotId,
            @Param("categoryId") Long categoryId,
            @Param("type") LotType type,
            @Param("activeStatus") LotStatus activeStatus,
            @Param("frozenStatus") UserStatus frozenStatus,
            Pageable pageable
    );

    @Query("""
        SELECT l.status AS status, COUNT(l.id) AS lotCount
        FROM Lot l
        WHERE l.user.id = :userId
        GROUP BY l.status
        """)
    List<StatusCount> countByStatusForUser(@Param("userId") Long userId);

    interface StatusCount {
        LotStatus getStatus();
        Long getLotCount();
    }

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select l from Lot l where l.status = :status and l.expiresAt <= :until and (l.archiveReminderAt is null or l.expiresAt <= :now) order by l.id")
    List<Lot> findDueForArchive(@Param("status") LotStatus status, @Param("until") java.time.Instant until, @Param("now") java.time.Instant now);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select l from Lot l where l.id = :id")
    java.util.Optional<Lot> findForUpdate(@Param("id") long id);

    Page<Lot> findAllByStatus(LotStatus status, Pageable pageable);
    java.util.Optional<Lot> findByUser_IdAndDraftKey(Long owner, String draftKey);
    List<Lot> findByStatusAndUser_StatusNot(LotStatus status, UserStatus userStatus);
    List<Lot> findByUser_IdAndStatus(Long userId, LotStatus status);
    @Query("""
            select l from Lot l join l.user u
            where l.category.id = :categoryId and l.type = :type
              and l.status in :statuses and u.status <> :frozenStatus
              and l.updatedAt >= :cutoff and l.estimatedCost > 0
              and l.estimatedCost <= :maximumCost
              and l.id <> :excludedLot and u.id <> :excludedOwner
            order by case when l.region = :region then 0 else 1 end, l.updatedAt desc, l.id desc
            """)
    List<Lot> findEstimateCandidates(@Param("categoryId") long categoryId, @Param("type") LotType type,
            @Param("statuses") List<LotStatus> statuses, @Param("frozenStatus") UserStatus frozenStatus,
            @Param("cutoff") java.time.Instant cutoff, @Param("maximumCost") BigDecimal maximumCost,
            @Param("excludedLot") long excludedLot, @Param("excludedOwner") long excludedOwner,
            @Param("region") String region, Pageable pageable);
}