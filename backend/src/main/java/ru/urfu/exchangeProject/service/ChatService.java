package ru.urfu.exchangeProject.service;

import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;

public interface ChatService {
    List<Chat> getByUser(User user);
    Chat getById(Long id);
    Message getMessageById(Long id);
    int getUnreadMessagesCount(Chat chat);
    List<Long> getUnreadMessageIds(Chat chat, User user);
    Message getLastMessage(Chat chat);
    Chat create(User initiator, User recipient, Lot lot, Offer offer, String messageText);
    void createMessage(Chat chat, User user, String text);
    void readMessage(Message message);
    void archive(Chat chat);
}
