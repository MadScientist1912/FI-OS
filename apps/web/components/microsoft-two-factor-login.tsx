"use client";

import {
  OAuthProvider,
  setPersistence,
  inMemoryPersistence,
  TotpMultiFactorGenerator,
  getMultiFactorResolver,
  multiFactor,
  signInWithPopup,
  signOut,
  type MultiFactorResolver,
  type TotpSecret,
  type UserCredential,
} from "firebase/auth";
import { useState } from "react";
import { useEffect, useRef } from "react";
import QRCode from "qrcode";
import { getFirebaseClientAuth } from "../modules/firebase/client";
import { PRODUCT_NAME } from "../modules/product";

type Step = "sign-in" | "enrol" | "challenge" | "complete";

export function MicrosoftTwoFactorLogin({ returnTo }: { returnTo: string }) {
  const [step, setStep] = useState<Step>("sign-in");
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  const [secret, setSecret] = useState<TotpSecret | null>(null);
  const [code, setCode] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function establishSession(credential: UserCredential) {
    const idToken = await credential.user.getIdToken(true);
    const response = await fetch("/api/v1/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as {
        error?: { message?: string; recovery_action?: string };
      };
      throw new Error(
        payload.error?.recovery_action ??
          payload.error?.message ??
          "The managed session could not be created",
      );
    }
    await signOut(getFirebaseClientAuth());
    window.location.assign(returnTo);
  }

  async function microsoftSignIn() {
    setBusy(true);
    setMessage("");
    const auth = getFirebaseClientAuth();
    const provider = new OAuthProvider("microsoft.com");
    provider.setCustomParameters({
      prompt: "select_account",
      ...(process.env.NEXT_PUBLIC_MICROSOFT_TENANT
        ? { tenant: process.env.NEXT_PUBLIC_MICROSOFT_TENANT }
        : {}),
    });
    try {
      await setPersistence(auth, inMemoryPersistence);
      const credential = await signInWithPopup(auth, provider);
      if (multiFactor(credential.user).enrolledFactors.length === 0) {
        const session = await multiFactor(credential.user).getSession();
        const nextSecret = await TotpMultiFactorGenerator.generateSecret(session);
        const accountName = credential.user.email ?? credential.user.uid;
        setSecret(nextSecret);
        setQrCode(
          nextSecret.generateQrCodeUrl(accountName, PRODUCT_NAME),
        );
        setStep("enrol");
        setMessage(
          "Scan the setup key in Microsoft Authenticator, then enter its six-digit code.",
        );
      } else {
        await establishSession(credential);
      }
    } catch (error) {
      const authError = error as { code?: string; message?: string };
      if (authError.code === "auth/multi-factor-auth-required") {
        const nextResolver = getMultiFactorResolver(auth, error as never);
        const totpHint = nextResolver.hints.find(
          (hint) => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID,
        );
        if (!totpHint) {
          setMessage("This account does not have the required authenticator factor.");
        } else {
          setResolver(nextResolver);
          setStep("challenge");
          setMessage("Enter the current code from Microsoft Authenticator.");
        }
      } else {
        setMessage(authError.message ?? "Microsoft sign-in could not be completed.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function enrolAuthenticator() {
    if (!secret || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMessage("");
    try {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, code);
      await multiFactor(getFirebaseClientAuth().currentUser!).enroll(
        assertion,
        "Microsoft Authenticator",
      );
      await signOut(getFirebaseClientAuth());
      setCode("");
      setSecret(null);
      setQrCode("");
      setStep("complete");
      setMessage(
        "Authenticator enrolment is complete. Sign in once more to verify both factors.",
      );
    } catch (error) {
      setMessage((error as Error).message || "That code could not be verified.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyChallenge() {
    if (!resolver || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMessage("");
    try {
      const hint = resolver.hints.find(
        (item) => item.factorId === TotpMultiFactorGenerator.FACTOR_ID,
      );
      if (!hint) throw new Error("No authenticator factor is enrolled");
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code);
      await establishSession(await resolver.resolveSignIn(assertion));
    } catch (error) {
      setMessage((error as Error).message || "That code could not be verified.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "sign-in" || step === "complete") {
    return (
      <div className="form-stack">
        {message && <p className="security-note">{message}</p>}
        <button className="button auth-submit" disabled={busy} onClick={microsoftSignIn}>
          {busy ? "Opening Microsoft…" : "Continue with Microsoft →"}
        </button>
      </div>
    );
  }

  return (
    <div className="form-stack">
      {step === "enrol" && (
        <>
          <div className="authenticator-qr" aria-label="Authenticator setup QR code">
            <QrCodeImage value={qrCode} />
          </div>
          <p className="security-note">
            Setup key: <code>{secret?.secretKey}</code>
          </p>
        </>
      )}
      <label>
        Authenticator code
        <input
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          pattern="[0-9]{6}"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        />
      </label>
      {message && <p className="security-note">{message}</p>}
      <button
        className="button auth-submit"
        disabled={busy || code.length !== 6}
        onClick={step === "enrol" ? enrolAuthenticator : verifyChallenge}
      >
        {busy ? "Verifying…" : step === "enrol" ? "Enrol authenticator" : "Verify and sign in"}
      </button>
    </div>
  );
}

function QrCodeImage({ value }: { value: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (value && canvas.current) {
      void QRCode.toCanvas(canvas.current, value, {
        width: 190,
        margin: 1,
        errorCorrectionLevel: "M",
      });
    }
  }, [value]);
  return <canvas ref={canvas} width={190} height={190} />;
}
