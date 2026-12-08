import { Redirect, router, Stack, type Href } from "expo-router";
import { Screen, Title } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { createChampionship } from "@/features/championships/api";
import { ChampionshipForm } from "@/features/championships/championship-form";

// US-19: creare campionat. Doar în perspectiva de Organizator de campionat.
export default function NewChampionshipScreen() {
  const session = useSession();
  if (!session) return <Redirect href="/" />;
  if (session.activeRole !== "CHAMPIONSHIP_ORGANIZER") return <Redirect href={"/championships" as Href} />;
  const { token } = session;

  return (
    <Screen>
      <Stack.Screen options={{ title: "Creează campionat" }} />
      <Title subtitle="După salvare, campionatul apare în listă și jucătorii din categoria aleasă se pot înscrie.">
        Campionat nou 🏅
      </Title>
      <ChampionshipForm
        submitLabel="Salvează campionatul"
        feature="crea un campionat"
        onSubmit={async (input) => {
          await createChampionship(token, input);
          router.replace("/championships" as Href);
        }}
      />
    </Screen>
  );
}
