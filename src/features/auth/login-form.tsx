"use client";

import { useState } from "react";
import { LoginFormAttempt } from "@/features/auth/login-form-attempt";

// "Use a different email" remounts the attempt, which resets its action state and the field.
export const LoginForm = () => {
  const [attempt, setAttempt] = useState(0);

  return (
    <LoginFormAttempt key={attempt} autoFocus={attempt > 0} onReset={() => setAttempt((value) => value + 1)} />
  );
};
