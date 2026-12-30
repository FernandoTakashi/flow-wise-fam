import { useState } from 'react';

/** O último valor não nulo: a folha continua com o conteúdo enquanto desce. */
export function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value && value !== last) setLast(value);
  return value ?? last;
}
