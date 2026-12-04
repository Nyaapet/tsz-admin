import { createContext, useContext } from "react";

/** 词形草稿的语音设置只用于在线试读，发布检查负责准备正式资产。 */
export const OnlineVoiceDraftContext = createContext(false);
export const useOnlineVoiceDraft = () => useContext(OnlineVoiceDraftContext);
