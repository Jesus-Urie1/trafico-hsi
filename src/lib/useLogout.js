export function useLogout() {
  return () => {
    window.location.href = "/logout";
  };
}
