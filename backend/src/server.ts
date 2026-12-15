import { createServer } from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { startConversationCleanup } from "./modules/chat/conversation-cleanup";
import { attachRealtime } from "./realtime/realtime";

const server = createServer(createApp());
attachRealtime(server);

// 0.0.0.0: serverul e accesibil din rețeaua locală, ca aplicația Expo de pe telefon să-l poată apela.
server.listen(env.PORT, "0.0.0.0", () => {
  console.log(`Sintetico API pornit pe portul ${env.PORT}`);
});

startConversationCleanup();
