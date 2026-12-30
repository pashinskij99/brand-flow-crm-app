import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
} from '@nestjs/common';

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const status = exception.getStatus();
    const exceptionResponse = exception.getResponse();

    const body: Record<string, any> =
      typeof exceptionResponse === 'string'
        ? { message: exceptionResponse }
        : (exceptionResponse as Record<string, any>);

    // Include custom error code if present on the exception instance
    if ('code' in exception && exception.code) {
      body.code = exception.code;
    }

    // Include retry timing if present on the exception instance
    if ('retryAfterSeconds' in exception && exception.retryAfterSeconds) {
      body.retryAfterSeconds = exception.retryAfterSeconds;
    }

    response.status(status).json({
      ...body,
      statusCode: status,
    });
  }
}
