import { ImageStyle, StyleSheet } from "react-native";
import { Image } from "expo-image";

const logo = require("../assets/images/logo.png");

export default function Logo({ styles, width }: { styles?: ImageStyle, width?: number }) {
  const inlineStyles = width ? {
    width: width,
    height: width * 65 / 220
  } : {};

  return <Image source={logo} style={[logoStyles.logo, inlineStyles, styles]}/>
}

const logoStyles = StyleSheet.create({
  logo: {
    width: 220,
    height: 65,
    objectFit: "contain",
  }
})
