package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.chat.Message;

@Repository
public interface MessageRepository extends JpaRepository<Message, Long> {
    java.util.Optional<Message> findFirstByChat_IdOrderByCreatedAtDescIdDesc(Long chatId);
    @org.springframework.data.jpa.repository.Query("select m.id from Message m where m.chat.id = :chatId and m.sender.id <> :viewer and m.readAt is null order by m.id")
    java.util.List<Long> unreadIds(Long chatId, Long viewer);
    @org.springframework.data.jpa.repository.Query("select count(m.id) from Message m where (m.chat.initiator.id = :viewer or m.chat.recipient.id = :viewer) and m.sender.id <> :viewer and m.readAt is null")
    long countUnread(Long viewer);
    @org.springframework.data.jpa.repository.Query("select m from Message m where m.chat.id = :chatId and (:before is null or m.id < :before) order by m.id desc")
    java.util.List<Message> pageBefore(long chatId, Long before, org.springframework.data.domain.Pageable pageable);
    @org.springframework.data.jpa.repository.Query("select m from Message m where m.chat.id = :chatId and m.id > :start order by m.id asc")
    java.util.List<Message> pageAfter(long chatId, long start, org.springframework.data.domain.Pageable pageable);

}
