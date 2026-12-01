package ru.urfu.exchangeProject.dto.complaint;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;
import ru.urfu.exchangeProject.model.complaint.ComplaintModeratorDecision;

import java.util.List;

public record ComplaintProcessRequest(
        @NotNull
        ComplaintModeratorDecision action,
        @JsonProperty("moderator_comment")
        String moderatorComment,
        List<ComplaintModeratorActionRequest> actions
) {
}
