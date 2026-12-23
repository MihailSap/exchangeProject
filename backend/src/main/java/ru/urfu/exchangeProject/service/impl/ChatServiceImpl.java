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
import ru.urfu.exchangeProject.repository.LotRepository;
import ru.urfu.exchangeProject.model.offer.OfferStatus;
import ru.urfu.exchangeProject.repository.MessageRepository;
import ru.urfu.exchangeProject.service.ChatService;
import ru.urfu.exchangeProject.service.NotificationService;

import java.time.Instant;
import java.util.*;

@Service
public class ChatServiceImpl implements ChatService {

    private final ChatRepository chatRepository;
    private final AccountEvents events;
    private final ru.urfu.exchangeProject.service.FileService fileService;
    private final LotRepository lotRepository;
    private final MessageRepository messageRepository;
    private final NotificationService notificationService;

    @Autowired
    public ChatServiceImpl(
            ChatRepository chatRepository,
            MessageRepository messageRepository,
            LotRepository lotRepository, ru.urfu.exchangeProject.service.FileService fileService, AccountEvents events,
            NotificationService notificationService
    ) {
        this.chatRepository = chatRepository;
        this.lotRepository = lotRepository;
        this.fileService = fileService;
        this.events = events;
        this.messageRepository = messageRepository;
        this.notificationService = notificationService;
    }

    @Transactional(rollbackFor = Exception.class)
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
            events.publish(chat.getInitiator().getId());
            events.publish(chat.getRecipient().getId());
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

        userChats.sort(Comparator.comparing((Chat chat) -> {
            Message last = getLastMessage(chat);
            return last == null ? chat.getCreatedAt() : last.getCreatedAt();
        }).thenComparing(Chat::getId).reversed());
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
        return chatRepository.findByInitiatorAndRecipientAndLot(initiator, recipient, lot)
                .or(() -> chatRepository.findByInitiatorAndRecipientAndLot(recipient, initiator, lot));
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
        return messageRepository.unreadIds(chat.getId(), user.getId());
    }

    @Override
    public Message getLastMessage(Chat chat) {
        return messageRepository.findFirstByChat_IdOrderByCreatedAtDescIdDesc(chat.getId()).orElse(null);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Chat create(User initiator, User recipient, Lot lot, Offer offer, String messageText){
        Lot locked = lotRepository.findForUpdate(lot.getId()).orElseThrow(() -> new NotFoundException(ErrorCode.CHAT_NOT_FOUND));
        if (offer == null && (messageText == null || messageText.isBlank() || messageText.length() > 2000)) {
            throw new BadRequestException();
        }
        Chat chat = getByUsersAndLot(initiator, recipient, locked).orElseGet(() -> {
            Chat created = new Chat();
            created.setInitiator(initiator);
            created.setRecipient(recipient);
            created.setLot(locked);
            created.setCreatedAt(Instant.now());
            created.setLastActivityAt(created.getCreatedAt());
            return chatRepository.save(created);
        });
        if (offer != null) {
            offer.setChat(chat);
            if (chat.getOffer() == null || (chat.getOffer().getStatus() != OfferStatus.ACCEPTED
                    && chat.getOffer().getStatus() != OfferStatus.HALF_COMPLETED)) {
                chat.setOffer(offer);
            }
        }
        if (locked.getStatus() == LotStatus.ACTIVE) {
            chat.setArchivedAt(null);
        }
        chatRepository.save(chat);
        if (messageText != null && !messageText.isBlank()) {
            createMessage(chat, initiator, messageText);
        }
        return chat;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void createMessage(Chat chat, User user, String text) {
        send(chat, user, text, List.of());
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Message send(Chat chat, User user, String text, List<org.springframework.web.multipart.MultipartFile> photos) {
        chat = chatRepository.findForUpdate(chat.getId()).orElseThrow(() -> new NotFoundException(ErrorCode.CHAT_NOT_FOUND));
        validateCanSendMessages(chat);
        if (photos == null) photos = List.of();
        if ((text == null || text.isBlank()) && photos.isEmpty() || (text != null && text.length() > 2000) || photos.size() > 5) throw new BadRequestException();
        if (!chat.getInitiator().getId().equals(user.getId()) && !chat.getRecipient().getId().equals(user.getId())) {
            throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        }
        Message message = new Message();
        message.setChat(chat);
        message.setSender(user);
        message.setText(text == null ? "" : text.trim());
        for (org.springframework.web.multipart.MultipartFile photo : photos) message.getPhotos().add(fileService.saveChatImage(photo));
        message.setCreatedAt(Instant.now());
        messageRepository.save(message);
        chat.setLastActivityAt(message.getCreatedAt());
        chatRepository.save(chat);
        chat.getMessages().add(message);
        User recipient = user.getId().equals(chat.getRecipient().getId()) ? chat.getInitiator() : chat.getRecipient();
        notificationService.create(recipient, NotificationType.NEW_MESSAGE, NotificationPriority.IMPORTANT,
                "Пришло новое сообщение", "Пришло новое сообщение.",
                "/chats?chat=" + chat.getId() + "&message=" + message.getId());
        events.publish(user.getId());
        return message;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Chat createWithPhotos(User initiator, User recipient, Lot lot, String text, List<org.springframework.web.multipart.MultipartFile> photos) {
        Lot locked = lotRepository.findForUpdate(lot.getId()).orElseThrow(() -> new NotFoundException(ErrorCode.CHAT_NOT_FOUND));
        if (locked.getStatus() != LotStatus.ACTIVE) throw new BadRequestException();
        Chat chat = getByUsersAndLot(initiator, recipient, locked).orElseGet(() -> {
            Chat created = new Chat();
            created.setInitiator(initiator);
            created.setRecipient(recipient);
            created.setLot(locked);
            created.setCreatedAt(Instant.now());
            created.setLastActivityAt(created.getCreatedAt());
            return chatRepository.save(created);
        });
        chat.setArchivedAt(null);
        chatRepository.save(chat);
        send(chat, initiator, text, photos);
        return chat;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void readMessage(Message message){
        message.setReadAt(Instant.now());
        messageRepository.save(message);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void archive(Chat chat){
        chat.setArchivedAt(Instant.now());
        chatRepository.save(chat);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void createLotUpdatedMessage(Chat chat, Lot lot) {
        Message message = new Message();
        message.setChat(chat);
        message.setSender(lot.getUser());
        message.setText("Лот «" + lot.getTitle() + "» изменён");
        message.setChangedLotId(lot.getId());
        message.setCreatedAt(Instant.now());
        messageRepository.save(message);
        chat.setLastActivityAt(message.getCreatedAt());
        chatRepository.save(chat);
        chat.getMessages().add(message);
    }

    private void validateCanSendMessages(Chat chat) {
        if (!canSendMessages(chat)) {
            throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        }
    }

    public boolean canSendMessages(Chat chat) {
        if (chat.getArchivedAt() != null) {
            return false;
        }
        LotStatus status = chat.getLot().getStatus();
        if (status == LotStatus.ACTIVE || status == LotStatus.ARCHIVED) {
            return true;
        }
        Offer offer = chat.getOffer();
        return status == LotStatus.IN_EXCHANGE && offer != null
                && (offer.getStatus() == OfferStatus.ACCEPTED || offer.getStatus() == OfferStatus.HALF_COMPLETED);
    }
}
