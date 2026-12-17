import { registerDecorator, ValidationOptions, ValidationArguments } from 'class-validator';

export function PasswordNotEqualEmail(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'passwordNotEqualEmail',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: any, _args: ValidationArguments) {
          const email = (_args.object as any).email;
          if (!value || !email) {
            return true;
          }
          return value.toLowerCase() !== email.toLowerCase();
        },
        defaultMessage(_args: ValidationArguments) {
          return 'Password cannot be the same as email';
        },
      },
    });
  };
}
