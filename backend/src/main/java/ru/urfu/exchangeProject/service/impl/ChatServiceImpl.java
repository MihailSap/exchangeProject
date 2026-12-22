package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.globalEx.ForbiddenException;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.chat.ChatStatus;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.ChatRepository;
import ru.urfu.exchangeProject.repository.MessageRepository;
import ru.urfu.exchangeProject.service.ChatService;
import ru.urfu.exchangeProject.service.NotificationService;

import java.time.Instant;
import java.util.*;

@Service
public class ChatServiceImpl implements ChatService {

    private final ChatRepository chatRepository;
    private final MessageRepository messageRepository;
    private final NotificationService notificationService;

    @Autowired
    public ChatServiceImpl(
            ChatRepository chatRepository,
            MessageRepository messageRepository,
            NotificationService notificationService
    ) {
        this.chatRepository = chatRepository;
        this.messageRepository = messageRepository;
        this.notificationService = notificationService;
    }

    @Transactional
    @Override
    public void readMessages(Long chatId, List<Long> messageIds, User user) {
        if (messageIds == null || messageIds.isEmpty()
                || messageIds.stream().anyMatch(Objects::isNull)) {
            throw new BadRequestException();
        }

        Chat chat = chatRepository.findById(chatId)
                .orElseThrow(() -> new NotFoundException(ErrorCode.CHAT_NOT_FOUND));

        if (!Objects.equals(chat.getInitiator().getId(), user.getId())
                && !Objects.equals(chat.getRecipient().getId(), user.getId())) {
            throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        }

        Set<Long> uniqueIds = new LinkedHashSet<>(messageIds);
        List<Message> messages = messageRepository.findAllById(uniqueIds);

        if (messages.size() != uniqueIds.size()) {
            throw new NotFoundException(ErrorCode.MESSAGE_NOT_FOUND);
        }

        Map<Long, Message> messagesById = new HashMap<>();
        for (Message message : messages) {
            messagesById.put(message.getId(), message);
        }

        for (Long messageId : uniqueIds) {
            Message message = messagesById.get(messageId);

            if (!Objects.equals(message.getChat().getId(), chatId)) {
                throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
            }

            if (Objects.equals(message.getSender().getId(), user.getId())) {
                throw new BadRequestException();
            }
        }

        Instant readAt = Instant.now();

        List<Message> messagesToUpdate = new ArrayList<>();
        for (Message message : messages) {
            if (message.getReadAt() == null) {
                message.setReadAt(readAt);
                messagesToUpdate.add(message);
            }
        }

        if (!messagesToUpdate.isEmpty()) {
            messageRepository.saveAll(messagesToUpdate);
        }
    }

    @Transactional(readOnly = true)
    @Override
    public List<Chat> getByUser(User user){
        List<Chat> initiatorChats = chatRepository.findByInitiator(user);
        List<Chat> recipientChats = chatRepository.findByRecipient(user);
        List<Chat> userChats = new ArrayList<>();

        userChats.addAll(initiatorChats);
        userChats.addAll(recipientChats);

        return userChats;
    }

    @Transactional(readOnly = true)
    @Override
    public Chat getById(Long id) {
        return chatRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.CHAT_NOT_FOUND));
    }

    @Transactional(readOnly = true)
    @Override
    public Optional<Chat> getByUsersAndLot(User initiator, User recipient, Lot lot){
        return chatRepository.findByInitiatorAndRecipientAndLot(initiator, recipient, lot);
    }

    @Transactional(readOnly = true)
    @Override
    public Message getMessageById(Long id) {
        return messageRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.MESSAGE_NOT_FOUND));
    }

    @Override
    public int getUnreadMessagesCount(Chat chat) {
        return (int) chat.getMessages().stream()
                .filter(message -> message.getReadAt() == null)
                .count();
    }

    @Transactional(readOnly = true)
    @Override
    public List<Long> getUnreadMessageIds(Chat chat, User user) {
        return chat.getMessages().stream()
                .filter(message -> message.getReadAt() == null)
                .filter(message -> !message.getSender().getId().equals(user.getId()))
                .map(Message::getId)
                .toList();
    }

    @Override
    public Message getLastMessage(Chat chat) {
        return chat.getMessages().stream()
                .max(Comparator.comparing(Message::getCreatedAt))
                .orElse(null);
    }

    @Transactional
    @Override
    public Chat create(User initiator, User recipient, Lot lot, Offer offer, String messageText){
        Instant instant = Instant.now();

        Chat chat = new Chat();
        chat.setInitiator(initiator);
        chat.setRecipient(recipient);
        chat.setLot(lot);
        chat.setOffer(offer);
        chat.setCreatedAt(instant);
        chatRepository.save(chat);

        validateCanSendMessages(chat);

        if(messageText != null && !messageText.isBlank()){
            Message message = new Message();
            message.setChat(chat);
            message.setSender(initiator);
            message.setText(messageText);
            message.setCreatedAt(instant);
            messageRepository.save(message);

            chat.setMessages(List.of(message));

            notificationService.create(
                    chat.getRecipient(),
                    NotificationType.NEW_MESSAGE,
                    NotificationPriority.IMPORTANT,
                    "Пришло новое сообщение",
                    "Пришло новое сообщение.",
                    null
            );
        }

        return chat;
    }

    @Transactional
    @Override
    public void createMessage(Chat chat, User user, String text){
        validateCanSendMessages(chat);

        Message message = new Message();
        message.setChat(chat);
        message.setSender(user);
        message.setText(text);
        message.setCreatedAt(Instant.now());

        User recipient;
        if(user.equals(chat.getRecipient())){
            recipient = chat.getInitiator();
        } else {
            recipient = chat.getRecipient();
        }

        notificationService.create(
                recipient,
                NotificationType.NEW_MESSAGE,
                NotificationPriority.INFO,
                "Пришло новое сообщение",
                "Пришло новое сообщение.",
                null
        );
        messageRepository.save(message);
    }

    @Transactional
    @Override
    public void readMessage(Message message){
        message.setReadAt(Instant.now());
        messageRepository.save(message);
    }

    @Transactional
    @Override
    public void archive(Chat chat){
        chat.setArchivedAt(Instant.now());
        chatRepository.save(chat);
    }

    private void validateCanSendMessages(Chat chat) {
        if (chat.getArchivedAt() != null) {
            throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        }

        LotStatus lotStatus = chat.getLot().getStatus();
        Offer offer = chat.getOffer();

        if (offer == null) {
            if (lotStatus != LotStatus.ACTIVE && lotStatus != LotStatus.IN_EXCHANGE) {
                throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
            }
            return;
        }

        boolean allowed = switch (offer.getStatus()) {
            case SENT, VIEWED -> lotStatus == LotStatus.ACTIVE;
            case ACCEPTED, HALF_COMPLETED -> lotStatus == LotStatus.IN_EXCHANGE;
            case REJECTED, CANCELLED -> lotStatus == LotStatus.ACTIVE;
            case COMPLETED -> false;
        };

        if (!allowed) {
            throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        }
    }
}
