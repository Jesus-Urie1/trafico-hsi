export function useLogin() {
  return async function login({ user, password }) {
    const fcm = localStorage.getItem("fcmToken") || "";

    const params = new URLSearchParams({
      user,
      password,
      fcm,
    });

    window.location.href = `/auth/login?${params.toString()}`;
  };
}
