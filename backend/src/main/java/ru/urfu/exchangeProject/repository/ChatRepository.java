package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;

@Repository
public interface ChatRepository extends JpaRepository<Chat, Long> {
    List<Chat> findByInitiator(User initiator);
    List<Chat> findByRecipient(User initiator);
}
