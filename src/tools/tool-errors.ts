import type { ZodError } from 'zod';
import { PathError, type PathErrorCode } from '../lib/paths.js';
import { RegexValidationError } from '../lib/regex-validate.js';

const PATH_ERROR_HINTS: Record<PathErrorCode, string> = {
  path_not_relative:
    'Use a path relative to a configured allowed root (e.g. src), never an absolute filesystem path.',
  path_traversal:
    'Remove ".." segments from path parameters; each scope must stay within the server allowlist.',
  path_outside_roots:
    'The path or explicit root must resolve under TEXT_SEARCH_MCP_ALLOWED_ROOTS (legacy RG_MCP_ALLOWED_ROOTS; same canonical paths as server config).',
  path_not_file:
    'For explicitFiles, each entry must exist and be a regular file under an allowed root.',
};

export function invalidArgumentsPayload(error: ZodError) {
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            error: 'invalid_arguments',
            message: 'Request failed input validation. Fix fields listed in details.',
            details: error.issues,
          },
          null,
          2,
        ),
      },
    ],
  };
}

export function executionFailedPayload(err: unknown) {
  if (err instanceof PathError) {
    const hint = PATH_ERROR_HINTS[err.code];
    return {
      isError: true as const,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              error: 'path_error',
              code: err.code,
              message: err.message,
              hint,
            },
            null,
            2,
          ),
        },
      ],
    };
  }
  if (err instanceof RegexValidationError) {
    return {
      isError: true as const,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              error: 'regex_validation',
              message: err.message,
              hint: 'Adjust the pattern, or set multiline: true if you intentionally use line breaks. Runtime regex is Rust (ripgrep), not JavaScript.',
            },
            null,
            2,
          ),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            error: 'execution_failed',
            message,
            hint: 'Unexpected failure while resolving paths or running search; check server stderr logs.',
          },
          null,
          2,
        ),
      },
    ],
  };
}
