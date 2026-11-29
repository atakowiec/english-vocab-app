import {View} from "react-native";
import {Link, useRouter} from "expo-router";
import ThemedInput from "@/components/theme/ThemedInput";
import ThemedButton from "@/components/theme/ThemedButton";
import {ThemedText} from "@/components/theme/ThemedText";
import HeightGap from "@/components/HeightGap";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { styles } from "@/app/(auth)/register";
import { HOME_ROUTE } from "@/constants/routes";
import { toFormErrors } from "@/utils/formErrors";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const auth = useAuth();
  const router = useRouter();

  async function handleLogin() {
    const newErrors: Errors = {}
    if (!email) {
      newErrors.email = "Email is required"
    }
    if (!password) {
      newErrors.password = "Password is required"
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return;
    }

    try {
      const session = await auth.signIn(email, password)
      if (!session) {
        setErrors({ general: "Unexpected error occurred. Please try again later." })
        return
      }
      router.replace(HOME_ROUTE)
    } catch (error) {
      setErrors(toFormErrors<Errors>(error))
      return
    }
  }

  return (
    <>
      <ThemedText type="subtitle">Login to your account</ThemedText>

      <View style={styles.inputsContainer}>
        <ThemedInput placeholder="Email"
                     autoCapitalize="none"
                     keyboardType="email-address"
                     style={[styles.input, errors.email && styles.errorInput]}
                     autoCorrect={false}
                     value={email}
                     onChangeText={setEmail}/>
        <ThemedText style={[styles.error, { display: errors.email ? "flex" : "none" }]}>
          {errors.email}
        </ThemedText>
        <ThemedInput placeholder="Password"
                     secureTextEntry
                     autoCapitalize="none"
                     style={[styles.input, errors.password && styles.errorInput]}
                     value={password}
                     onChangeText={setPassword}/>
        <ThemedText style={[styles.error, {display: errors.password ? "flex" : "none"}]}>
          {errors.password}
        </ThemedText>
        <ThemedText type="small" colorKey="accent_blue" style={{alignSelf: "flex-end", marginTop: 10, marginRight: 6}}>
          <Link href={{pathname: "/(auth)/forgot-password", params: {email}}}>Forgot password?</Link>
        </ThemedText>
      </View>
      <ThemedText style={[styles.generalError, {display: errors.general ? "flex" : "none"}]}>
        {errors.general}
      </ThemedText>
      <ThemedButton onPress={handleLogin}>Login</ThemedButton>

      <HeightGap heightPercent={0.05}/>

      <ThemedText type="default" style={{textAlign: "center"}} colorKey="text_secondary">
        Don&#39;t have an account?{" "}
        <ThemedText type="link" colorKey="text_secondary">
          <Link href="/(auth)/register">Sign up</Link>
        </ThemedText>
      </ThemedText>
    </>
  );
}

type Errors = {
  email?: string;
  password?: string;
  general?: string;
}
