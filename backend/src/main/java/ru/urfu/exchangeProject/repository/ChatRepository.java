package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;
import java.util.Optional;

@Repository
public interface ChatRepository extends JpaRepository<Chat, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select c from Chat c where c.id = :id")
    Optional<Chat> findForUpdate(@org.springframework.data.repository.query.Param("id") Long id);
    @org.springframework.data.jpa.repository.Query(value = """
        select distinct c from Chat c
        where (c.initiator.id = :viewer or c.recipient.id = :viewer)
          and (:folder = 'ANY' or (:folder = 'ARCHIVE' and (c.archivedAt is not null or c.lot.status in :closed))
               or (:folder = 'ACTIVE' and c.archivedAt is null and c.lot.status not in :closed))
          and (:q = '' or lower(c.lot.title) like concat('%', :q, '%')
               or (c.initiator.id <> :viewer and lower(c.initiator.name) like concat('%', :q, '%'))
               or (c.recipient.id <> :viewer and lower(c.recipient.name) like concat('%', :q, '%'))
               or exists (select i.id from OfferItem i where i.offer.chat.id = c.id and lower(i.lot.title) like concat('%', :q, '%')))
        order by c.lastActivityAt desc, c.id desc
        """, countQuery = """
        select count(c.id) from Chat c
        where (c.initiator.id = :viewer or c.recipient.id = :viewer)
          and (:folder = 'ANY' or (:folder = 'ARCHIVE' and (c.archivedAt is not null or c.lot.status in :closed))
               or (:folder = 'ACTIVE' and c.archivedAt is null and c.lot.status not in :closed))
          and (:q = '' or lower(c.lot.title) like concat('%', :q, '%')
               or (c.initiator.id <> :viewer and lower(c.initiator.name) like concat('%', :q, '%'))
               or (c.recipient.id <> :viewer and lower(c.recipient.name) like concat('%', :q, '%'))
               or exists (select i.id from OfferItem i where i.offer.chat.id = c.id and lower(i.lot.title) like concat('%', :q, '%')))
        """)
    org.springframework.data.domain.Page<Chat> search(long viewer, String folder, String q,
            List<ru.urfu.exchangeProject.model.lot.LotStatus> closed, org.springframework.data.domain.Pageable pageable);

    List<Chat> findByInitiator(User initiator);
    List<Chat> findByRecipient(User initiator);
    Optional<Chat> findByInitiatorAndRecipientAndLot(
            User initiator,
            User recipient,
            Lot lot
    );
}
