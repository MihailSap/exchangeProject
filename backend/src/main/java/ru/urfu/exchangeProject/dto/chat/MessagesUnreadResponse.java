package ru.urfu.exchangeProject.dto.chat;

import java.util.List;

public record MessagesUnreadResponse(List<Long> messagesUnreadIds) {
}
