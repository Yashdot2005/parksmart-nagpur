import { useCallback, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { errorMessageKey, serverFieldError, logError } from '../utils/errorHandler';

/**
 * Shared form behaviour for the whole app:
 *  - Zod validation, first on blur ("onTouched"), then live while correcting
 *  - every field validated on submit; focus + scroll to the first invalid field
 *  - valid values are preserved after a failed submit
 *  - duplicate submissions prevented (in-flight guard + disabled button)
 *  - server errors mapped back to the field that caused them when possible,
 *    otherwise shown as one short form-level message
 */
export function useZodForm(schema, { defaultValues, fieldMap = {} } = {}) {
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    criteriaMode: 'firstError',
  });
  const [formError, setFormError] = useState(null);
  const [submitFailed, setSubmitFailed] = useState(false);
  const inFlight = useRef(false);

  const scrollToFirstError = useCallback(() => {
    if (typeof document === 'undefined') return;
    requestAnimationFrame(() => {
      const el = document.querySelector('[aria-invalid="true"]');
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (document.activeElement !== el && typeof el.focus === 'function') el.focus({ preventScroll: true });
      }
    });
  }, []);

  const submit = useCallback(
    (onValid) =>
      form.handleSubmit(
        async (values) => {
          if (inFlight.current) return;
          inFlight.current = true;
          setFormError(null);
          setSubmitFailed(false);
          try {
            await onValid(values);
          } catch (err) {
            logError('form submit', err);
            const fieldErr = serverFieldError(err, fieldMap);
            if (fieldErr) {
              form.setError(fieldErr.field, { type: 'server', message: fieldErr.messageKey }, { shouldFocus: true });
              setSubmitFailed(true);
              scrollToFirstError();
            } else {
              setFormError(errorMessageKey(err));
            }
          } finally {
            inFlight.current = false;
          }
        },
        () => {
          setSubmitFailed(true);
          setFormError(null);
          scrollToFirstError();
        },
      ),
    [form, fieldMap, scrollToFirstError],
  );

  const errorCount = Object.keys(form.formState.errors).length;

  return {
    ...form,
    submit,
    formError,
    setFormError,
    submitFailed: submitFailed && errorCount > 0,
    errorCount,
  };
}
