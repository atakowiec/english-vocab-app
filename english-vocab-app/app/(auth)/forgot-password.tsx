import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useMutation } from "@apollo/client/react";
import ThemedInput from "@/components/theme/ThemedInput";
import ThemedButton from "@/components/theme/ThemedButton";
import { ThemedText } from "@/components/theme/ThemedText";
import HeightGap from "@/components/HeightGap";
import { styles as formStyles } from "@/app/(auth)/register";
import { useAuth } from "@/context/AuthContext";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { RequestPasswordResetDocument, ResetPasswordDocument } from "@/graphql/gql-generated";
import { toFormErrors } from "@/utils/formErrors";
import { HOME_ROUTE } from "@/constants/routes";
import { PASSWORD_MIN_LENGTH } from "@/constants/account";

type Errors = { email?: string; code?: string; newPassword?: string; confirm?: string; general?: string }

const RESEND_SECONDS = 30;

/** Two steps: the email gets a 6-digit code, then the code and a new password sign the user in. */
export default function ForgotPasswordScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const { applySession } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(params.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [resendIn, setResendIn] = useState(0);
  const [requestReset, { loading: requesting }] = useMutation(RequestPasswordResetDocument);
  const [resetPassword, { loading: resetting }] = useMutation(ResetPasswordDocument);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timeout = setTimeout(() => setResendIn(value => value - 1), 1000);
    return () => clearTimeout(timeout);
  }, [resendIn]);

  async function sendCode() {
    if (!email.trim()) {
      setErrors({ email: "Email is required" });
      return;
    }
    try {
      await requestReset({ variables: { email: email.trim() } });
      setErrors({});
      setStep("code");
      setResendIn(RESEND_SECONDS);
    } catch (error) {
      setErrors(toFormErrors<Errors>(error));
    }
  }

  async function reset() {
    const found: Errors = {};
    if (!/^\d{6}$/.test(code)) found.code = "Enter the 6-digit code from the email";
    if (password.length < PASSWORD_MIN_LENGTH) found.newPassword = `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`;
    else if (password !== confirm) found.confirm = "Passwords don't match";
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }

    try {
      const result = await resetPassword({ variables: { email: email.trim(), code, newPassword: password } });
      if (result.data) await applySession(result.data.resetPassword);
      router.replace(HOME_ROUTE);
    } catch (error) {
      setErrors(toFormErrors<Errors>(error));
    }
  }

  const busy = requesting || resetting;

  return (
    <>
      <ThemedText type="subtitle">{step === "email" ? "Reset your password" : "Check your email"}</ThemedText>
      <ThemedText colorKey="text_secondary" style={styles.lead}>
        {step === "email"
          ? "Enter the email of your account and we'll send you a 6-digit code."
          : `If ${email.trim()} has an account, a code is on its way. It's valid for 15 minutes.`}
      </ThemedText>

      <View style={formStyles.inputsContainer}>
        {step === "email" ? (
          <>
            <ThemedInput placeholder="Email" autoCapitalize="none" keyboardType="email-address" autoCorrect={false}
                         autoComplete="email" style={[formStyles.input, errors.email && formStyles.errorInput]}
                         value={email} onChangeText={value => {
                           setEmail(value);
                           setErrors({});
                         }}
                         returnKeyType="send" onSubmitEditing={() => void sendCode()}/>
            {errors.email ? <ThemedText style={formStyles.error}>{errors.email}</ThemedText> : null}
          </>
        ) : (
          <>
            <ThemedInput placeholder="000000" keyboardType="number-pad" maxLength={6} autoComplete="one-time-code"
                         textContentType="oneTimeCode" autoFocus
                         style={[formStyles.input, styles.code, errors.code && formStyles.errorInput]}
                         value={code} onChangeText={value => {
                           setCode(value.replace(/\D/g, ""));
                           setErrors({});
                         }}/>
            {errors.code ? <ThemedText style={formStyles.error}>{errors.code}</ThemedText> : null}
            <ThemedInput placeholder="New password" secureTextEntry autoCapitalize="none" textContentType="newPassword"
                         style={[formStyles.input, errors.newPassword && formStyles.errorInput]}
                         value={password} onChangeText={value => {
                           setPassword(value);
                           setErrors({});
                         }}/>
            {errors.newPassword ? <ThemedText style={formStyles.error}>{errors.newPassword}</ThemedText> : null}
            <ThemedInput placeholder="Repeat new password" secureTextEntry autoCapitalize="none" textContentType="newPassword"
                         style={[formStyles.input, errors.confirm && formStyles.errorInput]}
                         value={confirm} onChangeText={value => {
                           setConfirm(value);
                           setErrors({});
                         }}
                         returnKeyType="done" onSubmitEditing={() => void reset()}/>
            {errors.confirm ? <ThemedText style={formStyles.error}>{errors.confirm}</ThemedText> : null}
          </>
        )}
      </View>

      {errors.general ? <ThemedText style={formStyles.generalError}>{errors.general}</ThemedText> : null}

      <ThemedButton onPress={() => void (step === "email" ? sendCode() : reset())} disabled={busy}
                    style={[styles.button, busy && { opacity: 0.6 }]}>
        {busy
          ? <ActivityIndicator color="#fff"/>
          : <ThemedText>{step === "email" ? "Send code" : "Set new password"}</ThemedText>}
      </ThemedButton>

      {step === "code" && (
        <View style={styles.links}>
          <TouchableOpacity disabled={resendIn > 0 || busy} onPress={() => void sendCode()}>
            <ThemedText style={{ color: resendIn > 0 ? colors.text_secondary : colors.accent_blue }}>
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </ThemedText>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => {
            setStep("email");
            setCode("");
            setErrors({});
          }}>
            <ThemedText colorKey="text_secondary">Use another email</ThemedText>
          </TouchableOpacity>
        </View>
      )}

      <HeightGap heightPercent={0.04}/>

      <ThemedText type="default" style={{ textAlign: "center" }} colorKey="text_secondary">
        Remembered it?{" "}
        <ThemedText type="link" colorKey="text_secondary">
          <Link href="/(auth)/login">Log in</Link>
        </ThemedText>
      </ThemedText>
    </>
  );
}

const styles = StyleSheet.create({
  lead: { textAlign: "center", width: "85%", marginTop: 8 },
  code: { textAlign: "center", fontSize: 26, letterSpacing: 10, fontWeight: "600" },
  button: { minWidth: 200, alignItems: "center" },
  links: { flexDirection: "row", gap: 24, marginTop: 18 },
});
