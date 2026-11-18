"use client";
/**
 * Browser auth client. Talks only to this app's /api/auth routes; holds no
 * secrets. Session cookies are HttpOnly and not readable from JavaScript.
 */
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
