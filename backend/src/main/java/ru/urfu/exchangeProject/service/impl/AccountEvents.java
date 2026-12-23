package ru.urfu.exchangeProject.service.impl;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.scheduling.annotation.Scheduled;

@Service
public class AccountEvents {
    private final ConcurrentHashMap<Long, CopyOnWriteArrayList<SseEmitter>> listeners = new ConcurrentHashMap<>();
    private final AtomicLong sequence = new AtomicLong();

    public SseEmitter subscribe(Long userId) {
        SseEmitter emitter = new SseEmitter(30_000L);
        listeners.compute(userId, (key, connections) -> {
            var active = connections == null ? new CopyOnWriteArrayList<SseEmitter>() : connections;
            active.add(emitter);
            return active;
        });
        Runnable remove = () -> remove(userId, emitter);
        emitter.onCompletion(remove);
        emitter.onTimeout(() -> {
            remove.run();
            try { emitter.complete(); } catch (IllegalStateException ignored) { }
        });
        emitter.onError(error -> remove.run());
        send(userId, emitter, "sync");
        return emitter;
    }

    public void publish(Long userId) {
        Runnable action = () -> {
            var connections = listeners.get(userId);
            if (connections != null) connections.forEach(emitter -> send(userId, emitter, "sync"));
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { action.run(); }
            });
        } else action.run();
    }

    @Scheduled(fixedDelay = 10000)
    public void heartbeat() {
        listeners.forEach((userId, connections) -> connections.forEach(emitter -> send(userId, emitter, "heartbeat")));
    }

    private void remove(Long userId, SseEmitter emitter) {
        listeners.computeIfPresent(userId, (key, connections) -> {
            connections.remove(emitter);
            return connections.isEmpty() ? null : connections;
        });
    }

    private void send(Long userId, SseEmitter emitter, String type) {
        try {
            emitter.send(SseEmitter.event().id(Long.toString(sequence.incrementAndGet())).name(type).data("{}"));
        } catch (IOException | IllegalStateException error) {
            remove(userId, emitter);
        }
    }
}
