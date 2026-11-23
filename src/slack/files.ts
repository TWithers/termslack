import type { WebClient } from "@slack/web-api";
import type { MessageFile } from "../session/events";
import { messageFile } from "./convert/blocks";

/** What `files.info` says about a file, as the details a message keeps; undefined when Slack refuses (no access, file not found) or the call fails. */
export async function fetchFileDetails(
  client: WebClient,
  fileId: string,
): Promise<MessageFile | undefined> {
  try {
    const result = await client.files.info({ file: fileId });

    return result.ok ? messageFile(result.file) : undefined;
  } catch {
    return undefined;
  }
}
