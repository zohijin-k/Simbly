package dev.simbly;

public class ApiException extends RuntimeException {

  final int status;
  final String code;
  final String path;

  ApiException(int status, String code, String message) {
    this(status, code, message, "request");
  }

  ApiException(int status, String code, String message, String path) {
    super(message);
    this.status = status;
    this.code = code;
    this.path = path;
  }
}
