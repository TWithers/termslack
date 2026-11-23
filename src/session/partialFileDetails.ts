import type { Message, MessageFile } from "./events";

export type PartialFileDetails = {
  /**
   * Gets the details of the partly described files of these messages in the
   * background: one request per file id for the run, however often or by
   * whichever message it is asked for. A file already answered is filled in
   * at once (an edit brings the partial version back).
   */
  resolve(messages: Message[]): void;
};

/** Fills in the files Slack sent only in part, from `files.info`. A failed answer is kept as final: the file stays a placeholder and isn't asked for again. */
export function createPartialFileDetails({
  fetch,
  replace,
  isStopped,
}: {
  fetch: (fileId: string) => Promise<MessageFile | undefined>;
  replace: (file: MessageFile) => void;
  isStopped: () => boolean;
}): PartialFileDetails {
  const answers = new Map<string, Promise<MessageFile | undefined>>();

  return {
    resolve(messages) {
      const ids = new Set(
        messages.flatMap((message) =>
          message.files.flatMap((file) =>
            file.isPartial && file.id !== undefined ? [file.id] : [],
          ),
        ),
      );

      for (const id of ids) {
        let answer = answers.get(id);

        if (answer === undefined) {
          answer = fetch(id);
          answers.set(id, answer);
        }

        void answer.then((file) => {
          if (file !== undefined && !isStopped()) {
            replace(file);
          }
        });
      }
    },
  };
}
