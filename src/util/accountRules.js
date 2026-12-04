// accountRules.js - which accounts hold contacts, and which contacts may be
// changed - LuneOS Contacts app
//
// The rules are the legacy contactsui AccountList's: a contact is read-only
// when its account's CONTACTS provider says readOnlyData, when it is a SIM
// service-dialling ("sdn") entry, and, for editing, when its account is
// gone or the contact is a libpurple buddy.
//
// A SIM phonebook ("adn") contact may be changed and deleted, but through
// com.palm.service.contacts.sim, which writes the SIM: see isSim. New
// contacts are never made on the SIM.
//
// Pure module: no Enyo, so it is unit tested under Node.

function contactsProvider(inAccount) {
	var providers = (inAccount && inAccount.capabilityProviders) || [];
	for (var i = 0; i < providers.length; i++) {
		if (providers[i].capability === "CONTACTS") {
			return providers[i];
		}
	}
	return null;
}

//* The db8 kind contacts of this account are stored as (dbkinds or db_kinds).
function contactKind(inAccount) {
	var p = contactsProvider(inAccount);
	var kinds = p && (p.dbkinds || p.db_kinds);
	return (kinds && kinds.contact) || "";
}

function byId(inAccounts, inId) {
	for (var i = 0; i < (inAccounts || []).length; i++) {
		if (inAccounts[i]._id === inId) {
			return inAccounts[i];
		}
	}
	return null;
}

/**
	True for a contact of the SIM's phonebook: it holds a name and one
	number, and is saved and deleted through com.palm.service.contacts.sim.
*/
function isSim(inContact) {
	return !!inContact && /^com\.palm\.contact\.sim:/.test(inContact._kind || "");
}

//* The ids of the SIM accounts, one per SIM that has been in the phone.
function simAccountIds(inAccounts) {
	return (inAccounts || []).filter(function (inAccount) {
		return inAccount.templateId === "com.palm.sim";
	}).map(function (inAccount) { return inAccount._id; });
}

//* True when one of a person's contacts is in inSimIds ({contactId: true}).
function onSim(inPerson, inSimIds) {
	return ((inPerson && inPerson.contactIds) || []).some(function (inId) {
		return Object.prototype.hasOwnProperty.call(inSimIds || {}, inId);
	});
}

//* True when the app must not change or delete this contact.
function isReadOnly(inContact, inAccounts) {
	if (!inContact) {
		return true;
	}
	if (inContact.simEntryType === "sdn") {
		return true;
	}
	if (/^com\.palm\.contact\.libpurple:/.test(inContact._kind || "")) {
		return true;
	}
	var account = byId(inAccounts, inContact.accountId);
	if (!account) {
		return true;
	}
	var provider = contactsProvider(account);
	return !provider || !!provider.readOnlyData;
}

/**
	The accounts a new contact can be created in: a CONTACTS provider that
	is not read-only and is not the SIM, with a contact kind. Each entry is
	{accountId, kind, label, icon, templateId}.
*/
function writableAccounts(inAccounts) {
	return (inAccounts || []).filter(function(inAccount) {
		var p = contactsProvider(inAccount);
		return p && !p.readOnlyData && inAccount.templateId !== "com.palm.sim" && contactKind(inAccount) && !inAccount.beingDeleted;
	}).map(function(inAccount) {
		var name = inAccount.alias || inAccount.loc_name || inAccount.templateId;
		return {
			accountId: inAccount._id,
			kind: contactKind(inAccount),
			label: inAccount.username ? name + " (" + inAccount.username + ")" : name,
			icon: inAccount.icon && (inAccount.icon.loc_32x32 || inAccount.icon.loc_48x48) || "",
			templateId: inAccount.templateId
		};
	});
}

/**
	The account new contacts go to: the defaultAccountId pref when that
	account can still take contacts, else the device's own (palmprofile)
	account, else the first writable one; null when there is none.
*/
function defaultAccount(inAccounts, inDefaultAccountId) {
	var writable = writableAccounts(inAccounts), i;
	for (i = 0; i < writable.length; i++) {
		if (writable[i].accountId === inDefaultAccountId) {
			return writable[i];
		}
	}
	for (i = 0; i < writable.length; i++) {
		if (writable[i].templateId === "com.palm.palmprofile") {
			return writable[i];
		}
	}
	return writable[0] || null;
}

function icon(inAccounts, inAccountId) {
	var a = byId(inAccounts, inAccountId);
	return (a && a.icon && (a.icon.loc_32x32 || a.icon.loc_48x48)) || "";
}

function name(inAccounts, inAccountId) {
	var a = byId(inAccounts, inAccountId);
	return (a && (a.alias || a.loc_name)) || "";
}

/**
	Providers of a capability whose serviceName is inServiceName, e.g. the
	PHONE providers that can call a "type_skype" address. Each entry is
	{account, provider}.
*/
function providersFor(inAccounts, inCapability, inServiceName) {
	var out = [];
	(inAccounts || []).forEach(function(inAccount) {
		(inAccount.capabilityProviders || []).forEach(function(inP) {
			if (inP.capability === inCapability && (!inServiceName || inP.serviceName === inServiceName)) {
				out.push({account: inAccount, provider: inP});
			}
		});
	});
	return out;
}

/**
	The accounts that hold contacts, for the Preferences & Accounts list:
	[{accountId, name, username, icon, templateId, sync}], where sync is
	the CONTACTS provider's sync method, or "" when it has none.
*/
function contactsAccounts(inAccounts) {
	return (inAccounts || []).filter(function(inAccount) {
		return contactsProvider(inAccount) && !inAccount.beingDeleted;
	}).map(function(inAccount) {
		var p = contactsProvider(inAccount), i = inAccount.icon || {};
		return {
			accountId: inAccount._id,
			name: inAccount.alias || inAccount.loc_name || inAccount.templateId || "",
			username: typeof inAccount.username === "string" ? inAccount.username : "",
			icon: i.loc_32x32 || i.loc_48x48 || "",
			templateId: inAccount.templateId || "",
			sync: typeof p.sync === "string" ? p.sync : ""
		};
	});
}

/**
	The accounts First use lists as "your existing accounts": the contacts
	accounts but the device's own (palmprofile), which the legacy
	firstLaunchView left out as every device has it.
*/
function firstLaunchAccounts(inAccounts) {
	return contactsAccounts(inAccounts).filter(function(inA) {
		return inA.templateId !== "com.palm.palmprofile";
	});
}

/**
	The activity manager create call that syncs one account now, as the
	legacy Prefs' Sync Now made it; null for an account without a sync
	method.
*/
function syncActivity(inAccount) {
	if (!inAccount || !inAccount.sync) {
		return null;
	}
	return {
		activity: {
			type: {explicit: true, userInitiated: true, background: true},
			name: "'Sync Now' sync for " + inAccount.templateId + ", account " + inAccount.accountId,
			description: "Background sync for account " + inAccount.accountId + " from 'sync now' button",
			callback: {method: inAccount.sync, params: {accountId: inAccount.accountId}}
		},
		start: true
	};
}

/**
	What deleting a person does, as the legacy Edit view's Delete decided:
	the contacts that may be deleted go, read-only ones stay.
		{action: "all", ids}             every contact goes, and the person with them
		{action: "others", ids, readOnlyName}  the writable ones go, the person stays
		{action: "none", ids: [], readOnlyName} nothing may be deleted
		{action: "orphan", ids: []}      no contacts left: the linker deletes the person
	readOnlyName is the account of the first read-only contact ("" if gone).
	simIds are the ids of ids that are SIM contacts (isSim), deleted
	through the SIM service; there only when there are some.
*/
function deletePlan(inContacts, inAccounts) {
	var contacts = (inContacts || []).filter(function(inC) { return inC && inC._id; }), ids = [], readOnly = [];
	contacts.forEach(function(inC) {
		if (isReadOnly(inC, inAccounts)) {
			readOnly.push(inC);
		} else {
			ids.push(inC._id);
		}
	});
	if (!contacts.length) {
		return {action: "orphan", ids: []};
	}
	var out = readOnly.length ? {action: ids.length ? "others" : "none", ids: ids,
		readOnlyName: name(inAccounts, readOnly[0].accountId)} : {action: "all", ids: ids};
	var simIds = contacts.filter(function(inC) { return ids.indexOf(inC._id) >= 0 && isSim(inC); }).map(function(inC) {
		return inC._id;
	});
	if (simIds.length) {
		out.simIds = simIds;
	}
	return out;
}

module.exports = {
	contactsProvider: contactsProvider, contactKind: contactKind, byId: byId, isReadOnly: isReadOnly, isSim: isSim,
	simAccountIds: simAccountIds, onSim: onSim,
	writableAccounts: writableAccounts, defaultAccount: defaultAccount, icon: icon, name: name,
	providersFor: providersFor, contactsAccounts: contactsAccounts, firstLaunchAccounts: firstLaunchAccounts, syncActivity: syncActivity,
	deletePlan: deletePlan
};
