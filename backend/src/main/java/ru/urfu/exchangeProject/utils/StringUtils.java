package ru.urfu.exchangeProject.utils;

import java.text.Normalizer;
import java.util.Locale;

public final class StringUtils {

    public static String normalizeString(String value) {
        if (value == null) {
            return null;
        }

        return Normalizer.normalize(value, Normalizer.Form.NFC)
                .replaceAll("[\\s\\p{Z}]+", " ")
                .strip();
    }

    public static String normalizeSearchString(String value) {
        String normalized = normalizeString(value);

        return normalized == null ? null : normalized.toLowerCase(Locale.ROOT);
    }
}