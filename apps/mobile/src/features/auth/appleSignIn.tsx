// Metro uses appleSignIn.ios.tsx on iOS. Other platforms can keep loading
// updates on binaries built without either of the Apple sign-in modules.
type AppleSignInButtonProps = { dark: boolean; onPress: () => void };

export const appleSignInAvailable = async () => false;
export const AppleSignInButton = (_props: AppleSignInButtonProps) => null;

export async function requestAppleSignIn() {
  throw new Error("Apple sign-in is unavailable.");
}
