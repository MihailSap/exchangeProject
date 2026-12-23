package ru.urfu.exchangeProject.exception.handler;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.mail.MailException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import jakarta.validation.ConstraintViolationException;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import ru.urfu.exchangeProject.dto.exceptions.*;
import ru.urfu.exchangeProject.exception.customEx.InvalidRefreshTokenException;
import ru.urfu.exchangeProject.exception.customEx.news.*;
import ru.urfu.exchangeProject.exception.globalEx.ConflictException;
import ru.urfu.exchangeProject.exception.globalEx.ForbiddenException;
import ru.urfu.exchangeProject.exception.globalEx.NotFoundException;
import ru.urfu.exchangeProject.exception.globalEx.UnauthorizedException;

import java.util.List;

@ControllerAdvice
public class GlobalExceptionHandler {

    private final Logger logger = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(EmailExistsException.class)
    public ResponseEntity<ExceptionResponse> handleEmailExistsException(EmailExistsException ex){
        logger.error("EmailExistsException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.EMAIL_EXISTS_EXCEPTION, null, null);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(EmailNotConfirmedException.class)
    public ResponseEntity<ExceptionResponse> handleEmailNotConfirmed(EmailNotConfirmedException ex){
        logger.error("EmailNotConfirmed");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.EMAIL_NOT_CONFIRMED, null, null);
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(NameExistsException.class)
    public ResponseEntity<ExceptionResponse> handleNameExistsException(NameExistsException ex){
        logger.error("NameExistsException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.NAME_EXISTS_EXCEPTION, null, null);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(SlugExistsException.class)
    public ResponseEntity<ExceptionResponse> handleSlugExistsException(SlugExistsException ex){
        logger.error("SlugExistsException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.SLUG_EXISTS_EXCEPTION, null, null);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(CategoryCircularHierarchyException.class)
    public ResponseEntity<ExceptionResponse> handleSlugExistsException(CategoryCircularHierarchyException ex){
        logger.error("CategoryCircularHierarchyException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.CATEGORY_CIRCULAR_HIERARCHY_EXCEPTION, null, null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<ExceptionResponse> handleSlugExistsException(BadRequestException ex){
        logger.error("BadRequestException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.BAD_REQUEST, null, null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(InvalidCredentialsException.class)
    public ResponseEntity<ExceptionResponse> handleInvalidCredentialsException(InvalidCredentialsException ex){
        logger.error("InvalidCredentialsException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.INVALID_CREDENTIALS, null, null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(AccountFrozenException.class)
    public ResponseEntity<ExceptionResponse> handleAccountFrozenException(AccountFrozenException ex){
        logger.error("AccountFrozenException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.ACCOUNT_FROZEN, ex.getMessage(), null);
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(LotConflictException.class)
    public ResponseEntity<ExceptionResponse> handleLotConflictException(LotConflictException ex){
        logger.error("LotConflictException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.LOT_CONFLICT, null, null);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(MailException.class)
    public ResponseEntity<ExceptionResponse> handleMailException(MailException ex) {
        logger.error("Mail service unavailable: {}", ex.getMessage(), ex);

        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.EMAIL_SERVICE_UNAVAILABLE,
                "Почтовый сервис временно недоступен. Попробуйте позже.",
                null
        );

        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(UserConflictException.class)
    public ResponseEntity<ExceptionResponse> handleUserConflictException(UserConflictException ex){
        logger.error("LotConflictException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.USER_CONFLICT, null, null);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<ExceptionResponse> handleNotFoundEx(NotFoundException ex) {
        logger.error("NotFoundException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.NOT_FOUND_EXCEPTION, ex.getMessage(), null);
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(FileInvalidException.class)
    public ResponseEntity<ExceptionResponse> handleFileInvalidEx(FileInvalidException ex) {
        logger.error("FileInvalidException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.INVALID_EXCEPTION, null, null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ExceptionResponse> handleFileInvalidExByMaxUploadSizeExceededException(
            MaxUploadSizeExceededException ex) {
        logger.error("MaxUploadSizeExceededException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.PAYLOAD_TOO_LARGE, null, null);
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(ru.urfu.exchangeProject.exception.customEx.NotFoundException.class)
    public ResponseEntity<ExceptionResponse> handleCustomNotFoundException(
            ru.urfu.exchangeProject.exception.customEx.NotFoundException ex) {
        logger.error("ru.urfu.exchangeProject.exception.customEx.NotFoundException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ex.getErrorCode(), null, null);
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(LotForbiddenException.class)
    public ResponseEntity<ExceptionResponse> handleFileInvalidEx(LotForbiddenException ex) {
        logger.error("LotForbiddenException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.LOT_FORBIDDEN, null, null);
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ExceptionResponse> handleForbiddenEx(ForbiddenException ex) {
        logger.error("ForbiddenException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ex.getErrorCode(), null, null);
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<ExceptionResponse> handleUnauthorizedEx(UnauthorizedException ex) {
        logger.error("UnauthorizedException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ex.getErrorCode(), null, null);
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ExceptionResponse> handleConflictEx(ConflictException ex) {
        logger.error("ConflictException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ex.getErrorCode(), ex.getMessage(), null);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ExceptionResponse> handleValidationException(
            MethodArgumentNotValidException ex) {
        List<ExceptionDetails> details = ex.getBindingResult()
                .getFieldErrors()
                .stream()
                .map(error -> new ExceptionDetails(
                        error.getField(),
                        "Некорректно заполнено поле %s".formatted(error.getField())
                ))
                .toList();

        ExceptionErrorResponse errorResponse = new ExceptionErrorResponse(
                ErrorCode.VALIDATION_ERROR,
                null,
                details
        );

        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(errorResponse));
    }

    @ExceptionHandler(InvalidRefreshTokenException.class)
    public ResponseEntity<ExceptionResponse> handleInvalidException(InvalidRefreshTokenException ex) {
        logger.error("InvalidRefreshTokenException: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.INVALID_EXCEPTION, ex.getMessage(), null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(TokenExpiredException.class)
    public ResponseEntity<ExceptionResponse> handleTokenExpiredException(TokenExpiredException ex) {
        logger.error("TokenExpiredException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.TOKEN_EXPIRED, null, null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(TokenInvalidException.class)
    public ResponseEntity<ExceptionResponse> handleTokenInvalidException(TokenInvalidException ex) {
        logger.error("TokenInvalidException");
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.TOKEN_INVALID, null, null);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new ExceptionResponse(exceptionErrorResponse));
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ExceptionResponse> handleAuthenticationException(AuthenticationException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(new ExceptionResponse(
                new ExceptionErrorResponse(ErrorCode.UNAUTHORIZED, "Требуется авторизация. Войдите в аккаунт.", null)));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ExceptionResponse> handleAccessDeniedException(AccessDeniedException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ExceptionResponse(
                new ExceptionErrorResponse(ErrorCode.ACCESS_DENIED, "Недостаточно прав для выполнения операции.", null)));
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, MissingServletRequestParameterException.class,
            HandlerMethodValidationException.class, HttpMessageNotReadableException.class, ConstraintViolationException.class})
    public ResponseEntity<ExceptionResponse> handleInvalidParameters(Exception ex) {
        return ResponseEntity.badRequest().body(new ExceptionResponse(
                new ExceptionErrorResponse(ErrorCode.BAD_REQUEST, "Некорректные параметры запроса", null)));
    }

    @ExceptionHandler({org.springframework.dao.PessimisticLockingFailureException.class, org.springframework.orm.ObjectOptimisticLockingFailureException.class, org.springframework.dao.DataIntegrityViolationException.class})
    public ResponseEntity<ExceptionResponse> handleConcurrentChange(Exception ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ExceptionResponse(
                new ExceptionErrorResponse(ErrorCode.LOT_CONFLICT, "Данные изменились. Обновите страницу и повторите действие.", null)));
    }

    @ExceptionHandler(RateLimitExceededException.class)
    public ResponseEntity<ExceptionResponse> handleRateLimit(RateLimitExceededException ex) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(new ExceptionResponse(
                new ExceptionErrorResponse(ErrorCode.BAD_REQUEST, ex.getMessage(), null)));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ExceptionResponse> handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).body(new ExceptionResponse(
                new ExceptionErrorResponse(ErrorCode.BAD_REQUEST, "Неподдерживаемый формат запроса", null)));
    }

    @ExceptionHandler(AsyncRequestNotUsableException.class)
    public void handleDisconnectedClient(AsyncRequestNotUsableException ex) {
        logger.debug("Client disconnected: {}", ex.getMessage());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ExceptionResponse> handleException(Exception ex) {
        logger.error("Exception: {}", ex.getMessage(), ex);
        ExceptionErrorResponse exceptionErrorResponse = new ExceptionErrorResponse(
                ErrorCode.UNKNOWN_EXCEPTION, null, null);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(new ExceptionResponse(exceptionErrorResponse));
    }
}
