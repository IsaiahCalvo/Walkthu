import ExpoModulesCore

/// The App Store for the phone app's web screens (src/features/webShell/shellStore.ts).
/// KalvoeStore.swift does the work: Survey's own file, byte for byte.
public class KalvoeStoreModule: Module {
    public func definition() -> ModuleDefinition {
        Name("KalvoeStore")
        Events("change")

        OnCreate {
            Task { @MainActor [weak self] in
                KalvoeStore.shared.onChange = { self?.sendEvent("change", [:]) }
                KalvoeStore.shared.start()
            }
        }

        // A failure comes back as an answer: Expo wraps a thrown error in words of
        // its own, and these are read by a person.
        AsyncFunction("run") { (method: String, args: [String: Any]) async -> [String: Any] in
            do {
                return ["result": try await KalvoeStore.shared.call(method, args)]
            } catch {
                return ["failed": error.localizedDescription]
            }
        }
    }
}
