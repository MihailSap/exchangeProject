package ru.urfu.exchangeProject.service.impl;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.Future;
import org.springframework.mail.MailSendException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import jakarta.annotation.PreDestroy;

import ru.urfu.exchangeProject.service.EmailService;

@Service
public class EmailServiceImpl implements EmailService {

    @Value("${app.public-url}")
    private String publicUrl;

    @Value("${app.mail.from-address}")
    private String fromAddress;

    @Value("${app.mail.from-name}")
    private String fromName;

    @Value("${app.mail.send-timeout-ms}")
    private long mailSendTimeoutMs;

    private final JavaMailSender mailSender;
    private final ExecutorService mailExecutor;

    @Autowired
    public EmailServiceImpl(JavaMailSender mailSender) {
        this.mailSender = mailSender;
        ThreadFactory threadFactory = runnable -> {
            Thread thread = new Thread(runnable);
            thread.setName("mail-sender-" + UUID.randomUUID());
            thread.setDaemon(true);
            return thread;
        };
        this.mailExecutor = Executors.newCachedThreadPool(threadFactory);
    }

    @PreDestroy
    public void shutdownExecutor() {
        mailExecutor.shutdownNow();
    }

    @Override
    public void sendEmail(String to, String subject, String text) {
        Future<?> sendTask = mailExecutor.submit(() -> mailSender.send(mimeMessage -> {
            MimeMessageHelper message = new MimeMessageHelper(mimeMessage, false, StandardCharsets.UTF_8.name());
            message.setFrom(fromAddress, fromName);
            message.setTo(to);
            message.setSubject(subject);
            message.setText(text, false);
        }));

        try {
            sendTask.get(mailSendTimeoutMs, TimeUnit.MILLISECONDS);
        } catch (TimeoutException ex) {
            sendTask.cancel(true);
            throw new MailSendException("Превышено время отправки письма", ex);
        } catch (InterruptedException ex) {
            sendTask.cancel(true);
            Thread.currentThread().interrupt();
            throw new MailSendException("Отправка письма была прервана", ex);
        } catch (ExecutionException ex) {
            Throwable cause = ex.getCause();
            if (cause instanceof org.springframework.mail.MailException mailException) {
                throw mailException;
            }
            throw new MailSendException("Не удалось отправить письмо", ex);
        }
    }

    @Override
    public void sendEmailConfirmEmail(String email, String token) {
        String confirmationUrl = publicUrl + "/confirm-email?token=" + token;
        sendEmail(
                email,
                "ExchangeIt: Подтверждение почты",
                "Для подтверждения почты перейдите по ссылке: " + confirmationUrl
        );
    }

    @Override
    public void sendPasswordResetEmail(String email, String token) {
        String passwordResetUrl = publicUrl + "/reset-password?token=" + token;
        sendEmail(
                email,
                "ExchangeIt: Сброс пароля",
                "Для сброса пароля перейдите по ссылке: " + passwordResetUrl
        );
    }
}
