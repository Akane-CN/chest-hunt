/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_LSP_URL?: string;
  readonly VITE_CKB_RPC_URL?: string;
  readonly VITE_GAME_URL?: string;
  readonly VITE_TEST_BUILD?: string;
}
