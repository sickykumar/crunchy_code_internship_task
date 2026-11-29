import { ValidationError } from '../lib/errors.js';

function formatZodIssues(prefix, issues) {
  return issues.map((issue) => ({
    path: issue.path.length > 0 ? `${prefix}.${issue.path.join('.')}` : prefix,
    message: issue.message,
  }));
}

/**
 * Validates params, query, and body at the route boundary using Zod.
 * Assigns parsed/coerced values back onto req so controllers receive clean data.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const details = [];

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        details.push(...formatZodIssues('params', result.error.issues));
      } else {
        req.params = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        details.push(...formatZodIssues('query', result.error.issues));
      } else {
        req.query = result.data;
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        details.push(...formatZodIssues('body', result.error.issues));
      } else {
        req.body = result.data;
      }
    }

    if (details.length > 0) {
      next(new ValidationError(details));
      return;
    }

    next();
  };
}
