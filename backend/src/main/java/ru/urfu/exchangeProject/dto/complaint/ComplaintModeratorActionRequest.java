package ru.urfu.exchangeProject.dto.complaint;

import com.fasterxml.jackson.annotation.JsonProperty;
import ru.urfu.exchangeProject.model.complaint.ComplaintModeratorAction;

public record ComplaintModeratorActionRequest(
        ComplaintModeratorAction type,
        @JsonProperty("lot_id")
        Long lotId,
        @JsonProperty("user_id")
        Long userId
) {
}
