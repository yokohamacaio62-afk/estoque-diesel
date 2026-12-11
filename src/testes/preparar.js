// Preparação dos testes (npm test): banco IndexedDB de mentira e limpeza da tela entre um teste e outro.
import 'fake-indexeddb/auto'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => cleanup())
