package ru.urfu.exchangeProject.dto.complaint;

import ru.urfu.exchangeProject.model.complaint.ComplaintStatus;

public record ComplaintShortResponse(
        Long id,
        ComplaintStatus status
) {
}
