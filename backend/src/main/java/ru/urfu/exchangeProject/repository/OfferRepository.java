package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.offer.OfferStatus;

import java.util.List;

@Repository
public interface OfferRepository extends
        JpaRepository<Offer, Long>,
        JpaSpecificationExecutor<Offer> {

    @Query("select count(distinct o.id) from Offer o left join o.items i where o.targetSnapshot like concat('%', :name, '%') or i.lotSnapshot like concat('%', :name, '%')")
    long countSnapshotPhoto(@Param("name") String name);
    @Query("select count(distinct o.id) from Offer o left join o.items i where (o.initiator.id = :viewer or o.recipient.id = :viewer) and (o.targetSnapshot like concat('%', :name, '%') or i.lotSnapshot like concat('%', :name, '%'))")
    long countSnapshotPhotoForViewer(@Param("name") String name, @Param("viewer") Long viewer);

    @Query("select distinct o.targetLot.id from Offer o where o.initiator.id = :userId")
    List<Long> findTargetIdsByInitiator(@Param("userId") Long userId);

    @Query("select o.id from Offer o where o.chat.id = :id order by o.createdAt desc, o.id desc")
    List<Long> findIdsByChatId(@Param("id") Long id);

    @Query("select o.status as status, o.recipient.id as recipientId, count(o.id) as count from Offer o where o.recipient.id = :userId or o.initiator.id = :userId group by o.status, o.recipient.id")
    List<OfferCount> countByDirectionAndStatus(@Param("userId") long userId);

    interface OfferCount {
        OfferStatus getStatus();
        Long getRecipientId();
        long getCount();
    }

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from Offer o where o.id = :id")
    java.util.Optional<Offer> findForUpdate(@Param("id") long id);

    @Query("""
        SELECT DISTINCT o
        FROM Offer o
        LEFT JOIN o.items item
        WHERE o.id <> :offerId
          AND o.status IN :statuses
          AND (
              o.targetLot.id IN :lotIds
              OR item.lot.id IN :lotIds
          )
        """)
    List<Offer> findOtherOffersByLotIds(
            @Param("offerId") Long offerId,
            @Param("statuses") List<OfferStatus> statuses,
            @Param("lotIds") List<Long> lotIds
    );

    @Query("""
    SELECT COUNT(DISTINCT o)
    FROM Offer o
    LEFT JOIN o.items item
    WHERE o.status IN :statuses
      AND (
          o.targetLot.id = :lotId
          OR item.lot.id = :lotId
      )
      AND (
          o.initiator.id = :userId
          OR o.recipient.id = :userId
      )
    """)
    long countExchangeOffersByLotAndParticipant(
            @Param("lotId") Long lotId,
            @Param("userId") Long userId,
            @Param("statuses") List<OfferStatus> statuses
    );

    @Query("""
        SELECT o
        FROM Offer o
        WHERE (o.initiator.id = :userId OR o.recipient.id = :userId)
          AND o.status IN :statuses
        """)
    List<Offer> findPendingOffersByUserId(
            @Param("userId") Long userId,
            @Param("statuses") List<OfferStatus> statuses
    );
}