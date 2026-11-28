import {
  configureDiskByteUnits,
  DiskLizardRuntime,
} from "@/pages/disk-utility/runtime"
import DiskUtilityPage from "@/pages/disk-utility"
import { DiskMotionProvider } from "@/pages/disk-utility/motion-ui"
import { ThemeProvider } from "@/components/dl/theme"
import { Toast } from "@/components/dl/toast"
import { diskUtilityFixture, fixtureStorage } from "@/fixture"

configureDiskByteUnits("macos")
const fixturePlatform = {
  platform: "desktop" as const,
  os: "macos" as const,
  diskUtility: diskUtilityFixture,
  windowFullscreen: true,
  storage: fixtureStorage,
}

function App() {
  return (
    <ThemeProvider>
      <DiskMotionProvider>
        <Toast.Region />
        <DiskLizardRuntime platform={fixturePlatform}>
          <DiskUtilityPage />
        </DiskLizardRuntime>
      </DiskMotionProvider>
    </ThemeProvider>
  )
}

export default App
