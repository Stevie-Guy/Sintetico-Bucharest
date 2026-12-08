import { Redirect, router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { ErrorState, LoadingState, Screen, Title } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { canEditChampionship, getChampionship, updateChampionship } from "@/features/championships/api";
import { ChampionshipForm } from "@/features/championships/championship-form";
import { useResource } from "@/lib/use-resource";

// US-19: editare campionat (organizatorul lui sau Administratorul; verificat și de server).
export default function EditChampionshipScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const championship = useResource(
    () => (session ? getChampionship(session.token, String(id)) : Promise.resolve(null)),
    [session?.token, id],
  );

  if (!session) return <Redirect href="/" />;
  const { token } = session;
  const data = championship.data?.championship;
  // Ecranul se poate deschide și direct, după adresă: fără drept de editare, înapoi la listă.
  if (data && !canEditChampionship(session, data)) return <Redirect href={"/championships" as Href} />;

  return (
    <Screen>
      <Stack.Screen options={{ title: "Editează campionatul" }} />
      <Title subtitle="Modificările se văd imediat în aplicație.">Editează campionatul</Title>
      {championship.loading && !data ? (
        <LoadingState />
      ) : championship.error && !data ? (
        <ErrorState message={championship.error} onRetry={championship.reload} />
      ) : data ? (
        <ChampionshipForm
          key={data.id}
          initial={data}
          submitLabel="Salvează modificările"
          feature="modifica un campionat"
          onSubmit={async (input) => {
            await updateChampionship(token, String(id), input);
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}
