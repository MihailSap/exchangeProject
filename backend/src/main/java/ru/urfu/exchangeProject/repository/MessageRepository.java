package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import ru.urfu.exchangeProject.model.chat.Message;

@Repository
public interface MessageRepository extends JpaRepository<Message, Long> {
}
