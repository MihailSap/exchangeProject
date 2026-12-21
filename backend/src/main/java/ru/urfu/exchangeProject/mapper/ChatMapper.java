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

    public ChatResponse mapToChatResponse(
            Chat chat,
            LotResponse lotResponse,
            UserShortResponse userShortResponse,
            MessageShortResponse lastMessage,
            int unreadCount
    ){
        return new ChatResponse(
                chat.getId(),
                lotResponse,
                userShortResponse,
                lastMessage,
                unreadCount,
                chat.getArchivedAt() == null ? "ACTIVE" : "ARCHIVED"
        );
    }

    public MessageShortResponse mapToMessageShortResponse(Message message){
        if (message == null) {
            return null;
        }
        return new MessageShortResponse(
                message.getText(),
                message.getCreatedAt()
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
                message.getCreatedAt()
        );
    }
}
