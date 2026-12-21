package ru.urfu.exchangeProject.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;
import ru.urfu.exchangeProject.PathsConstants;
import ru.urfu.exchangeProject.dto.BaseResponse;
import ru.urfu.exchangeProject.dto.chat.*;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.review.ReviewStatistics;
import ru.urfu.exchangeProject.dto.user.UserShortResponse;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.customEx.news.LotConflictException;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.exception.globalEx.ConflictException;
import ru.urfu.exchangeProject.exception.globalEx.ForbiddenException;
import ru.urfu.exchangeProject.mapper.ChatMapper;
import ru.urfu.exchangeProject.mapper.LotMapper;
import ru.urfu.exchangeProject.mapper.UserMapper;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.chat.ChatStatus;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.user.Role;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.service.AuthService;
import ru.urfu.exchangeProject.service.ChatService;
import ru.urfu.exchangeProject.service.LotService;
import ru.urfu.exchangeProject.service.ReviewService;
import ru.urfu.exchangeProject.utils.UserValidationUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

@Tag(name = "Чаты")
@RestController
@RequestMapping(PathsConstants.ROOT + PathsConstants.CHATS)
public class ChatController {

    private final ChatService chatService;
    private final AuthService authService;
    private final ReviewService reviewService;
    private final LotService lotService;
    private final ChatMapper chatMapper;
    private final LotMapper lotMapper;
    private final UserMapper userMapper;

    @Autowired
    public ChatController(
            ChatService chatService,
            AuthService authService,
            ReviewService reviewService,
            LotService lotService,
            ChatMapper chatMapper,
            LotMapper lotMapper,
            UserMapper userMapper
    ) {
        this.chatService = chatService;
        this.authService = authService;
        this.reviewService = reviewService;
        this.lotService = lotService;
        this.chatMapper = chatMapper;
        this.lotMapper = lotMapper;
        this.userMapper = userMapper;
    }

    @Operation(description = "Список чатов пользователя")
    @GetMapping
    public BaseResponse<List<ChatResponse>> getByUser(){
        User authenticatedUser = authService.getAuthenticatedUser();
        List<Chat> chats = chatService.getByUser(authenticatedUser);

        List<ChatResponse> responses = new ArrayList<>();
        for(Chat chat : chats){
            responses.add(mapToChatResponse(chat, authenticatedUser));
        }

        return new BaseResponse<>(responses);
    }

    @Operation(description = "Детали чата")
    @GetMapping("/{id}")
    public BaseResponse<ChatResponse> getById(@PathVariable("id") Long id) {
        User authenticatedUser = authService.getAuthenticatedUser();
        Chat chat = chatService.getById(id);
        validateChatMember(chat, authenticatedUser);

        ChatResponse chatResponse = mapToChatResponse(chat, authenticatedUser);
        return new BaseResponse<>(chatResponse);
    }

    @Operation(description = "Отправка сообщения")
    @PostMapping("/{id}/messages")
    public void sendMessage(
            @PathVariable("id") Long id, @RequestBody @Valid MessageRequest messageRequest){
        User authenticatedUser = authService.getAuthenticatedUser();
        UserValidationUtils.validateEmailConfirmed(authenticatedUser);
        UserValidationUtils.validateUserStatus(authenticatedUser);

        Chat chat = chatService.getById(id);
        if(chat.getArchivedAt() != null){
            throw new ConflictException(ErrorCode.CHAT_CONFLICT);
        }
        validateChatMember(chat, authenticatedUser);

        String messageText = messageRequest.text();
        if(messageText.isBlank()){
            throw new BadRequestException();
        }
        chatService.createMessage(chat, authenticatedUser, messageText);
    }

    @Operation(description = "Получение сообщений из чата")
    @GetMapping("/{id}/messages")
    public BaseResponse<List<MessageResponse>> getMessages(@PathVariable("id") Long id){
        User authenticatedUser = authService.getAuthenticatedUser();
        Chat chat = chatService.getById(id);
        validateChatMember(chat, authenticatedUser);

        List<MessageResponse> messageResponses = chatMapper.mapToMessagesResponse(chat.getMessages());
        return new BaseResponse<>(messageResponses);
    }

    @Operation(description = "Отметить сообщения как прочитанные")
    @PostMapping("/{id}/read")
    public void readMessages(@PathVariable("id") Long id, @RequestBody MessagesReadRequest messagesReadRequest){
        User authenticatedUser = authService.getAuthenticatedUser();
        UserValidationUtils.validateEmailConfirmed(authenticatedUser);

        if(messagesReadRequest.ids() == null || messagesReadRequest.ids().isEmpty()){
            throw new BadRequestException();
        }
        for(Long messageId : messagesReadRequest.ids()){
            Message message = chatService.getMessageById(messageId);
            validateChatMember(message.getChat(), authenticatedUser);
            if(authenticatedUser.equals(message.getSender())){
                throw new BadRequestException();
            }
            if(message.getReadAt() != null){
                continue;
            }
            chatService.readMessage(message);
        }
    }

    @Operation(description = "Получить id непрочитанных сообщений")
    @GetMapping("/{id}/messages/unread")
    public BaseResponse<MessagesUnreadResponse> getUnreadMessagesIds(@PathVariable("id") Long id){
        User authenticatedUser = authService.getAuthenticatedUser();
        Chat chat = chatService.getById(id);
        validateChatMember(chat, authenticatedUser);
        List<Long> unreadMessageIds = chatService.getUnreadMessageIds(chat, authenticatedUser);
        return new BaseResponse<>(new MessagesUnreadResponse(unreadMessageIds));
    }

    @Operation(description = "Создать чат")
    @PostMapping
    public BaseResponse<ChatResponse> create(@RequestBody @Valid ChatCreateRequest chatCreateRequest) throws LotNotFoundException {
        User authenticatedUser = authService.getAuthenticatedUser();
        UserValidationUtils.validateEmailConfirmed(authenticatedUser);
        UserValidationUtils.validateUserStatus(authenticatedUser);


        Lot targetLot = lotService.getById(chatCreateRequest.lotId());
        User lotOwner = targetLot.getUser();
        if (Objects.equals(lotOwner.getId(), authenticatedUser.getId())) {
            throw new ConflictException(ErrorCode.SELF_CHAT_NOT_ALLOWED);
        }
        if(lotOwner.getStatus() == UserStatus.FROZEN){
            throw new ForbiddenException(ErrorCode.ACCOUNT_FROZEN);
        }
        if (targetLot.getStatus() != LotStatus.ACTIVE) {
            throw new LotConflictException();
        }

        Optional<Chat> existingChatOptional = chatService.getByUsersAndLot(authenticatedUser, lotOwner, targetLot);
        if(existingChatOptional.isPresent()){
            Chat chat = existingChatOptional.get();
            ChatResponse chatResponse = mapToChatResponse(chat, authenticatedUser);
            return new BaseResponse<>(chatResponse);
        }

        Chat chat = chatService.create(
                authenticatedUser, lotOwner, targetLot, null, chatCreateRequest.message());
        ChatResponse chatResponse = mapToChatResponse(chat, authenticatedUser);
        return new BaseResponse<>(chatResponse);
    }

    private void validateChatMember(Chat chat, User user){
        if(!user.equals(chat.getInitiator())
                && !user.equals(chat.getRecipient())){
            throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        }
    }

    private ChatResponse mapToChatResponse(Chat chat, User authenticatedUser){
        int unreadMessagesCount = chatService.getUnreadMessageIds(chat, authenticatedUser).size();
        User interlocutor = getInterlocutor(chat, authenticatedUser);
        Lot lot = chat.getLot();
        User lotOwner = lot.getUser();
        ReviewStatistics lotOwnerReviewStatistics = reviewService.getReviewStatistics(lotOwner.getId());
        ReviewStatistics interlocutorReviewStatistics = reviewService.getReviewStatistics(interlocutor.getId());
        LotResponse lotResponse = lotMapper.mapToLotResponse(lot, lotOwnerReviewStatistics);

        UserShortResponse userShortResponse = userMapper.mapToUserShortResponse(
                interlocutor,
                interlocutorReviewStatistics
        );

        Message lastMessage = chatService.getLastMessage(chat);
        MessageShortResponse messageShortResponse = chatMapper.mapToMessageShortResponse(lastMessage);
        return chatMapper.mapToChatResponse(
                chat,
                lotResponse,
                userShortResponse,
                messageShortResponse,
                unreadMessagesCount
        );
    }

    private User getInterlocutor(Chat chat, User authenticatedUser) {
        if (Objects.equals(chat.getInitiator().getId(), authenticatedUser.getId())) {
            return chat.getRecipient();
        }

        if (Objects.equals(chat.getRecipient().getId(), authenticatedUser.getId())) {
            return chat.getInitiator();
        }

        throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
    }
}
