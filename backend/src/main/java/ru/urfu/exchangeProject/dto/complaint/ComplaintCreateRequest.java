package ru.urfu.exchangeProject.dto.complaint;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import ru.urfu.exchangeProject.model.complaint.ComplaintReason;
import ru.urfu.exchangeProject.model.complaint.ComplaintTargetType;

import java.util.List;

public record ComplaintCreateRequest(
        @NotNull
        @JsonProperty("target_type")
        ComplaintTargetType targetType,
        @JsonProperty("target_lot_id")
        Long targetLotId,
        @JsonProperty("target_user_id")
        Long targetUserId,
        @JsonProperty("target_message_id")
        Long targetMessageId,
        ComplaintReason reason,
        @JsonProperty("custom_reason")
        @Size(max = 500)
        String customReason,
        @Size(max = 500)
        String comment,
        @JsonProperty("attachment_urls")
        List<String> attachmentUrls
) {
}
