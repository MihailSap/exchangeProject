package ru.urfu.exchangeProject.dto.chat;

import com.fasterxml.jackson.annotation.JsonProperty;
import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.user.UserShortResponse;
import ru.urfu.exchangeProject.model.chat.ChatStatus;

public record ChatResponse(
        long id,
        LotResponse lot,
        UserShortResponse interlocutor,
        @JsonProperty("last_message")
        MessageShortResponse lastMessage,
        @JsonProperty("unread_count")
        int unreadCount,
        String status,
        @JsonProperty("can_send") boolean canSend,
        ru.urfu.exchangeProject.dto.offer.OfferResponse offer,
        @JsonProperty("offer_ids") java.util.List<Long> offerIds
) {
}
