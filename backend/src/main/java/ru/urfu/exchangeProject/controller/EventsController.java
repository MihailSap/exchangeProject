package ru.urfu.exchangeProject.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import ru.urfu.exchangeProject.service.AuthService;
import ru.urfu.exchangeProject.service.impl.AccountEvents;

@RestController
public class EventsController {
    private final AuthService auth;
    private final AccountEvents events;

    public EventsController(AuthService auth, AccountEvents events) {
        this.auth = auth;
        this.events = events;
    }

    @GetMapping(value = "/api/v1/events", produces = "text/event-stream")
    public SseEmitter open() {
        return events.subscribe(auth.getAuthenticatedUser().getId());
    }
}
