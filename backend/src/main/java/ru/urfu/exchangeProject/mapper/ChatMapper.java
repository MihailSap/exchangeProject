package ru.urfu.exchangeProject.mapper;

import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.dto.chat.ChatResponse;
import ru.urfu.exchangeProject.dto.chat.MessageResponse;
import ru.urfu.exchangeProject.dto.chat.MessageShortResponse;
import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.user.UserShortResponse;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.chat.Message;

import java.util.ArrayList;
import java.util.List;

@Component
public class ChatMapper {
    private final OfferMapper offerMapper;
    private final ru.urfu.exchangeProject.service.ChatService chatService;
    private final ru.urfu.exchangeProject.repository.OfferRepository offerRepository;

    public ChatMapper(OfferMapper offerMapper, ru.urfu.exchangeProject.service.ChatService chatService, ru.urfu.exchangeProject.repository.OfferRepository offerRepository) {
        this.offerMapper = offerMapper;
        this.chatService = chatService;
        this.offerRepository = offerRepository;
    }

    public ChatResponse mapToChatResponse(
            Chat chat,
            LotResponse lotResponse,
            UserShortResponse userShortResponse,
            MessageShortResponse lastMessage,
            int unreadCount,
            ru.urfu.exchangeProject.model.user.User viewer
    ){
        return new ChatResponse(
                chat.getId(),
                lotResponse,
                userShortResponse,
                lastMessage,
                unreadCount,
                chat.getArchivedAt() != null || java.util.List.of(ru.urfu.exchangeProject.model.lot.LotStatus.COMPLETED, ru.urfu.exchangeProject.model.lot.LotStatus.DELETED, ru.urfu.exchangeProject.model.lot.LotStatus.HIDDEN).contains(chat.getLot().getStatus()) ? "ARCHIVED" : "ACTIVE",
                viewer.getStatus() == ru.urfu.exchangeProject.model.user.UserStatus.ACTIVE && viewer.isEmailConfirmed() && chatService.canSendMessages(chat),
                chat.getOffer() == null ? null : offerMapper.mapToOfferResponse(chat.getOffer(), viewer.getId()),
                offerRepository.findIdsByChatId(chat.getId())
        );
    }

    public MessageShortResponse mapToMessageShortResponse(Message message){
        if (message == null) {
            return null;
        }
        return new MessageShortResponse(
                message.getText(),
                message.getCreatedAt(),
                !message.getPhotos().isEmpty()
        );
    }

    public List<MessageResponse> mapToMessagesResponse(List<Message> messages){
        List<MessageResponse> messageResponses = new ArrayList<>();
        for(Message message : messages){
            messageResponses.add(mapToMessageResponse(message));
        }
        return messageResponses;
    }

    public MessageResponse mapToMessageResponse(Message message){
        return new MessageResponse(
                message.getId(),
                message.getSender().getId(),
                message.getText(),
                message.getCreatedAt(),
                message.getReadAt(),
                message.getChangedLotId(),
                message.getPhotos().stream().map(file -> "/chats/" + message.getChat().getId() + "/messages/" + message.getId() + "/photos/" + message.getPhotos().indexOf(file)).toList()
        );
    }
}
