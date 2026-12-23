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
    private final ru.urfu.exchangeProject.repository.MessageRepository messageRepository;
    private final ru.urfu.exchangeProject.repository.ChatRepository chatRepository;
    private final ru.urfu.exchangeProject.service.FileService fileService;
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
            UserMapper userMapper, ru.urfu.exchangeProject.repository.MessageRepository messageRepository, ru.urfu.exchangeProject.service.FileService fileService, ru.urfu.exchangeProject.repository.ChatRepository chatRepository
    ) {
        this.chatService = chatService;
        this.messageRepository = messageRepository;
        this.fileService = fileService;
        this.chatRepository = chatRepository;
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

    @GetMapping("/page")
    public BaseResponse<java.util.Map<String, Object>> page(@RequestParam(defaultValue = "") String q,
            @RequestParam(required = false) Boolean archived, @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100 || q.length() > 100) throw new BadRequestException();
        User user = authService.getAuthenticatedUser();
        String query = q.trim().toLowerCase(java.util.Locale.ROOT);
        var result = chatRepository.search(user.getId(), archived == null ? "ANY" : archived ? "ARCHIVE" : "ACTIVE", query,
                List.of(LotStatus.DELETED, LotStatus.COMPLETED, LotStatus.HIDDEN), org.springframework.data.domain.PageRequest.of(page - 1, size));
        var items = result.getContent().stream().map(chat -> mapToChatResponse(chat, user)).toList();
        return new BaseResponse<>(java.util.Map.of("items", items, "total", result.getTotalElements(), "unread_count", messageRepository.countUnread(user.getId())));
    }

    @GetMapping("/by-lot/{id}")
    public BaseResponse<ChatResponse> byLot(@PathVariable Long id) throws LotNotFoundException {
        User user = authService.getAuthenticatedUser();
        Lot lot = lotService.getById(id);
        return new BaseResponse<>(chatService.getByUsersAndLot(user, lot.getUser(), lot).map(chat -> mapToChatResponse(chat, user)).orElse(null));
    }

    private boolean isArchived(Chat chat) {
        return chat.getArchivedAt() != null || chat.getLot().getStatus() == LotStatus.COMPLETED
                || chat.getLot().getStatus() == LotStatus.DELETED || chat.getLot().getStatus() == LotStatus.HIDDEN;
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
    @PostMapping(value = "/{id}/messages", consumes = org.springframework.http.MediaType.APPLICATION_JSON_VALUE)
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

        List<MessageResponse> messageResponses = chatMapper.mapToMessagesResponse(chat.getMessages().stream()
                .sorted(java.util.Comparator.comparing(Message::getCreatedAt).thenComparing(Message::getId)).toList());
        return new BaseResponse<>(messageResponses);
    }

    @Operation(description = "Отметить сообщения как прочитанные")
    @PostMapping("/{id}/read")
    public void readMessages(@PathVariable("id") Long id, @RequestBody MessagesReadRequest messagesReadRequest){
        User authenticatedUser = authService.getAuthenticatedUser();
        UserValidationUtils.validateEmailConfirmed(authenticatedUser);

        List<Long> messageIds = messagesReadRequest.ids();
        if (messageIds == null || messageIds.isEmpty()
                || messageIds.stream().anyMatch(Objects::isNull)) {
            throw new BadRequestException();
        }

        Chat chat = chatService.getById(id);
        validateChatMember(chat, authenticatedUser);

        chatService.readMessages(id, messageIds, authenticatedUser);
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
    @PostMapping(consumes = org.springframework.http.MediaType.APPLICATION_JSON_VALUE)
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

        Chat chat = chatService.create(
                authenticatedUser, lotOwner, targetLot, null, chatCreateRequest.message());
        ChatResponse chatResponse = mapToChatResponse(chat, authenticatedUser);
        return new BaseResponse<>(chatResponse);
    }

    @PostMapping(value = "/{id}/messages", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public BaseResponse<MessageResponse> sendMultipart(@PathVariable Long id, @RequestParam(required = false) String text,
            @RequestPart(value = "photos", required = false) List<org.springframework.web.multipart.MultipartFile> photos) {
        User user = authService.getAuthenticatedUser();
        UserValidationUtils.validateEmailConfirmed(user);
        UserValidationUtils.validateUserStatus(user);
        Chat chat = chatService.getById(id);
        validateChatMember(chat, user);
        return new BaseResponse<>(chatMapper.mapToMessageResponse(chatService.send(chat, user, text, photos)));
    }

    @PostMapping(consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public BaseResponse<ChatResponse> createMultipart(@RequestParam(name = "lot_id") Long lotId, @RequestParam(required = false) String text,
            @RequestPart(value = "photos", required = false) List<org.springframework.web.multipart.MultipartFile> photos) throws LotNotFoundException {
        User user = authService.getAuthenticatedUser();
        UserValidationUtils.validateEmailConfirmed(user);
        UserValidationUtils.validateUserStatus(user);
        Lot lot = lotService.getById(lotId);
        if (lot.getUser().equals(user) || lot.getUser().getStatus() == UserStatus.FROZEN || lot.getStatus() != LotStatus.ACTIVE) throw new BadRequestException();
        return new BaseResponse<>(mapToChatResponse(chatService.createWithPhotos(user, lot.getUser(), lot, text, photos), user));
    }

    @GetMapping("/{id}/messages/{messageId}/photos/{index}")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> photo(@PathVariable Long id, @PathVariable Long messageId, @PathVariable int index) throws Exception {
        User user = authService.getAuthenticatedUser();
        Chat chat = chatService.getById(id);
        validateChatMember(chat, user);
        Message message = chatService.getMessageById(messageId);
        if (!message.getChat().getId().equals(id) || index < 0 || index >= message.getPhotos().size()) throw new BadRequestException();
        var resource = fileService.getPrivateResource(message.getPhotos().get(index));
        String type = resource.getFilename().endsWith(".webp") ? "image/webp" : java.nio.file.Files.probeContentType(resource.getFile().toPath());
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.parseMediaType(type == null ? "application/octet-stream" : type)).body(resource);
    }

    @GetMapping("/{id}/history")
    public BaseResponse<java.util.Map<String, Object>> history(@PathVariable Long id, @RequestParam(required = false) Long before,
            @RequestParam(required = false) Long after, @RequestParam(name = "around_message_id", required = false) Long around,
            @RequestParam(defaultValue = "40") int limit) {
        if (limit < 1 || limit > 100 || before != null && (after != null || around != null) || after != null && around != null) throw new BadRequestException();
        Chat chat = chatService.getById(id);
        validateChatMember(chat, authService.getAuthenticatedUser());
        if (around != null && !chatService.getMessageById(around).getChat().getId().equals(id)) throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
        var page = org.springframework.data.domain.PageRequest.of(0, limit + 1);
        if (after != null) {
            List<Message> rows = new ArrayList<>(messageRepository.pageAfter(id, after, page));
            boolean newer = rows.size() > limit;
            if (newer) rows.remove(rows.size() - 1);
            return new BaseResponse<>(java.util.Map.of("items", chatMapper.mapToMessagesResponse(rows), "has_more", false, "has_newer", newer));
        }
        List<Message> rows = new ArrayList<>(messageRepository.pageBefore(id, around == null ? before : Long.valueOf(around + 1), page));
        boolean more = rows.size() > limit;
        if (more) rows.remove(rows.size() - 1);
        java.util.Collections.reverse(rows);
        boolean newer = around != null && !messageRepository.pageAfter(id, around, org.springframework.data.domain.PageRequest.of(0, 1)).isEmpty();
        return new BaseResponse<>(java.util.Map.of("items", chatMapper.mapToMessagesResponse(rows), "has_more", more, "has_newer", newer));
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
                unreadMessagesCount,
                authenticatedUser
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
