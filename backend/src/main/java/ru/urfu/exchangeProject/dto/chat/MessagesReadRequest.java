package ru.urfu.exchangeProject.dto.chat;

import java.util.List;

public record MessagesReadRequest(
        List<Long> ids
) {
}
